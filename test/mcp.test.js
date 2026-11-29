import { describe, expect, test } from 'bun:test';
import { handle, csp } from '../src/index.js';

const OSRM = { code: 'Ok', routes: [{ distance: 1629.1, duration: 1317.6, geometry: { type: 'LineString', coordinates: [[14.5, 46.05], [14.51, 46.06]] }, legs: [{ steps: [{ name: 'Slovenska', distance: 100, maneuver: { type: 'depart', bearing_after: 90 } }, { name: '', distance: 0, maneuver: { type: 'arrive' } }] }] }] };
const PLACES = {
  ljubljana: [{ name: 'Ljubljana', address: '1000 Ljubljana, Slovenia', kind: 'City', lat: 46.05003, lon: 14.50693 }],
  bled: [{ name: 'Bled', address: '4260 Bled, Slovenia', kind: 'Town', lat: 46.36833, lon: 14.11361 }, { name: 'Bled Island', lat: 46.3627, lon: 14.0916 }],
};

let calls = [];
let osrmOk = true;
let searchOk = true;
const deps = {
  cache: null,
  fetch: async (u) => {
    u = String(u);
    calls.push(u);
    if (u.startsWith('https://search.flisk.si/api/places')) {
      if (!searchOk) return new Response('x', { status: 500 });
      const q = new URL(u).searchParams.get('q').toLowerCase();
      return Response.json({ q, places: PLACES[q] || [] });
    }
    if (u.startsWith('https://routing.openstreetmap.de/')) return osrmOk ? Response.json(OSRM) : Response.json({ code: 'NoRoute' });
    throw new Error(`unexpected fetch ${u}`);
  },
};
const env = { SEARCH_ORIGIN: 'https://search.flisk.si', PUBLIC_ORIGIN: 'https://maps.flisk.si' };
const reset = () => {
  calls = [];
  osrmOk = true;
  searchOk = true;
};
const post = (body, method = 'POST') => handle(new Request('https://maps.flisk.si/mcp', { method, headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env, deps);
const rpc = async (method, params, id = 1) => (await post({ jsonrpc: '2.0', id, method, params })).json();
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const osrmCall = () => calls.find((u) => u.startsWith('https://routing.openstreetmap.de/'));

describe('protocol', () => {
  test('initialize advertises tools and prompts', async () => {
    const j = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    expect(j.result.capabilities).toEqual({ tools: {}, prompts: {} });
    expect(j.result.serverInfo.name).toBe('flisk-maps');
  });
  test('ping', async () => expect((await rpc('ping')).result).toEqual({}));
  test('tools/list has 4 read-only tools with titles and described properties', async () => {
    const { tools } = (await rpc('tools/list')).result;
    expect(tools.map((t) => t.name).sort()).toEqual(['find_place', 'get_directions', 'map_link', 'plan_day_out']);
    for (const t of tools) {
      expect(t.title).toBeTruthy();
      expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });
      for (const p of Object.values(t.inputSchema.properties)) expect(p.description).toBeTruthy();
      expect(t.run).toBeUndefined();
    }
  });
  test('prompts/list has 2 prompts and prompts/get names the tool', async () => {
    const { prompts } = (await rpc('prompts/list')).result;
    expect(prompts.map((p) => p.name).sort()).toEqual(['find_a_place_on_the_map', 'get_directions_between']);
    const g = (await rpc('prompts/get', { name: 'get_directions_between', arguments: { from: 'Bled', to: 'Ljubljana' } })).result;
    expect(g.messages[0].role).toBe('user');
    expect(g.messages[0].content.type).toBe('text');
    expect(g.messages[0].content.text).toContain('get_directions');
    expect((await rpc('prompts/get', { name: 'find_a_place_on_the_map', arguments: { q: 'pharmacy' } })).result.messages[0].content.text).toContain('find_place');
    expect((await rpc('prompts/get', { name: 'find_a_place_on_the_map', arguments: {} })).error.code).toBe(-32602);
  });
  test('unknown tool is -32602, unknown method is -32601', async () => {
    expect((await rpc('tools/call', { name: 'nope', arguments: {} })).error.code).toBe(-32602);
    expect((await rpc('resources/list')).error.code).toBe(-32601);
  });
  test('a notification is a 202 with no body', async () => {
    const r = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(r.status).toBe(202);
    expect(await r.text()).toBe('');
  });
  test('bad JSON is a 400', async () => {
    const r = await post('{nope');
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe(-32700);
  });
  test('GET is a 405 with a hint, OPTIONS is a 204', async () => {
    const g = await handle(new Request('https://maps.flisk.si/mcp'), env, deps);
    expect(g.status).toBe(405);
    expect((await g.json()).hint).toContain('POST');
    const o = await handle(new Request('https://maps.flisk.si/mcp', { method: 'OPTIONS' }), env, deps);
    expect(o.status).toBe(204);
    expect(o.headers.get('access-control-allow-methods')).toContain('POST');
  });
});

describe('get_directions', () => {
  test('coordinates are lat,lon in and lon,lat out to OSRM', async () => {
    reset();
    const r = await call('get_directions', { from: '46.05,14.5', to: '46.06,14.51' });
    expect(r.isError).toBeUndefined();
    expect(osrmCall()).toContain('/routed-car/route/v1/driving/14.5,46.05;14.51,46.06');
    expect(r.structuredContent.from).toMatchObject({ lat: 46.05, lon: 14.5 });
    expect(r.structuredContent.to).toMatchObject({ lat: 46.06, lon: 14.51 });
    expect(r.structuredContent.distance).toBe(1629);
    expect(r.structuredContent.duration).toBe(1318);
    expect(r.structuredContent.steps.map((s) => s.text)).toEqual(['Head east on Slovenska', 'Arrive at your destination']);
    expect(r.structuredContent.geometry).toBeUndefined();
    expect(r.structuredContent.map_url).toBe('https://maps.flisk.si/?place=46.06,14.51');
    expect(r.content[0].type).toBe('text');
    expect(r.content[0].text).toContain('1.6 km');
    expect(calls.some((u) => u.includes('search.flisk.si'))).toBe(false);
  });
  test('lat,lon is not lon,lat: a point that only works one way', async () => {
    reset();
    // lat 46.05 / lon -120.5 is valid; read as lon,lat it would be lon 46.05 / lat -120.5 (out of range)
    expect((await call('get_directions', { from: '46.05,-120.5', to: '46.06,-120.4' })).isError).toBeUndefined();
    expect(osrmCall()).toContain('/driving/-120.5,46.05;-120.4,46.06');
    reset();
    // lat 120 is not a latitude, so this must be refused, not silently swapped
    const bad = await call('get_directions', { from: '120.5,46.05', to: '46.06,14.51' });
    expect(bad.isError).toBe(true);
    expect(osrmCall()).toBeUndefined();
  });
  test('place names are resolved with the first place from search', async () => {
    reset();
    const r = await call('get_directions', { from: 'Ljubljana', to: 'Bled', profile: 'bike' });
    expect(r.isError).toBeUndefined();
    expect(calls.filter((u) => u.includes('search.flisk.si/api/places?q=')).length).toBe(2);
    expect(osrmCall()).toContain('/routed-bike/route/v1/driving/14.50693,46.05003;14.11361,46.36833');
    expect(r.structuredContent.from.name).toBe('Ljubljana');
    expect(r.structuredContent.to.name).toBe('Bled');
    expect(r.structuredContent.map_url).toBe('https://maps.flisk.si/?place=46.36833,14.11361&name=Bled&address=4260%20Bled%2C%20Slovenia');
  });
  test('profile defaults to car and include_geometry adds the line', async () => {
    reset();
    const r = await call('get_directions', { from: '46.05,14.5', to: '46.06,14.51', include_geometry: true });
    expect(r.structuredContent.profile).toBe('car');
    expect(osrmCall()).toContain('/routed-car/');
    expect(r.structuredContent.geometry.type).toBe('LineString');
  });
  test('no route is an error, not a throw', async () => {
    reset();
    osrmOk = false;
    const r = await call('get_directions', { from: '46.05,14.5', to: '46.06,14.51' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain('No car route');
  });
  test('bad coordinates, unknown place, unknown profile, missing args and a dead search are errors', async () => {
    reset();
    expect((await call('get_directions', { from: '95,200', to: '46.06,14.51' })).isError).toBe(true);
    expect((await call('get_directions', { from: 'Nowhereville', to: '46.06,14.51' })).content[0].text).toContain('No place found');
    expect((await call('get_directions', { from: '46.05,14.5', to: '46.06,14.51', profile: 'rocket' })).isError).toBe(true);
    expect((await call('get_directions', { from: '46.05,14.5' })).isError).toBe(true);
    expect((await call('get_directions', undefined)).isError).toBe(true);
    searchOk = false;
    expect((await call('get_directions', { from: 'Ljubljana', to: 'Bled' })).isError).toBe(true);
    expect(osrmCall()).toBeUndefined();
  });
});

describe('find_place and map_link', () => {
  test('find_place returns places with map links and passes lat/lon to search', async () => {
    reset();
    const r = await call('find_place', { q: 'Bled', lat: 46.05, lon: 14.5 });
    expect(r.structuredContent.places.length).toBe(2);
    expect(r.structuredContent.places[0]).toMatchObject({ name: 'Bled', lat: 46.36833, lon: 14.11361 });
    expect(r.structuredContent.places[0].map_url).toBe('https://maps.flisk.si/?place=46.36833,14.11361&name=Bled&address=4260%20Bled%2C%20Slovenia');
    expect(r.structuredContent.places[1].map_url).toBe('https://maps.flisk.si/?place=46.3627,14.0916&name=Bled%20Island');
    const u = new URL(calls[0]);
    expect(u.searchParams.get('lat')).toBe('46.05');
    expect(u.searchParams.get('lon')).toBe('14.5');
  });
  test('find_place errors are plain sentences', async () => {
    reset();
    expect((await call('find_place', { q: 'Nowhereville' })).isError).toBe(true);
    expect((await call('find_place', { q: '  ' })).isError).toBe(true);
    expect((await call('find_place', { q: 'Bled', lat: 99, lon: 0 })).isError).toBe(true);
    searchOk = false;
    expect((await call('find_place', { q: 'Bled' })).isError).toBe(true);
  });
  test('map_link builds the URL with no network', async () => {
    reset();
    const r = await call('map_link', { lat: 46.0503, lon: 14.5069, name: 'Café & Bar' });
    expect(r.structuredContent.url).toBe('https://maps.flisk.si/?place=46.0503,14.5069&name=Caf%C3%A9%20%26%20Bar');
    expect(r.content[0].text).toBe(r.structuredContent.url);
    expect(calls.length).toBe(0);
    expect((await call('map_link', { lat: 91, lon: 0 })).isError).toBe(true);
    expect((await call('map_link', { lat: 'x', lon: 0 })).isError).toBe(true);
  });
});

describe('the rest of the site', () => {
  test('existing routes still work', async () => {
    reset();
    const r = await handle(new Request('https://maps.flisk.si/api/route?from=14.5,46.05&to=14.51,46.06'), env, deps);
    expect((await r.json()).distance).toBe(1629);
    expect((await handle(new Request('https://maps.flisk.si/nope'), env, deps)).status).toBe(404);
    expect((await handle(new Request('https://maps.flisk.si/', { method: 'POST' }), env, deps)).status).toBe(405);
    expect((await handle(new Request('https://maps.flisk.si/robots.txt'), env, deps)).status).toBe(200);
  });
  test('the CSP on / is unchanged', async () => {
    const r = await handle(new Request('https://maps.flisk.si/'), env, deps);
    expect(r.headers.get('content-security-policy')).toBe(csp('https://search.flisk.si'));
    expect(csp('https://search.flisk.si')).toBe(
      "default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com https://flisk.si https://flisk.sh; style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com; font-src https://fonts.gstatic.com; worker-src blob:; child-src blob:; img-src 'self' data: blob: https:; connect-src 'self' https://search.flisk.si https://unpkg.com https://overpass-api.de https://overpass.private.coffee https://maps.mail.ru https://tiles.openfreemap.org https://server.arcgisonline.com https://analytics.flisk.si https://flisk.sh; frame-src https://search.flisk.si; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    );
  });
  test('the icon is a real 512x512 PNG', async () => {
    const b = new Uint8Array(await Bun.file(new URL('../public/icon-512.png', import.meta.url)).arrayBuffer());
    expect([...b.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const v = new DataView(b.buffer);
    expect([v.getUint32(16), v.getUint32(20)]).toEqual([512, 512]);
  });
});

test('favicon.ico is the same PNG as icon-512.png (served from public/ by the assets binding)', () => {
  const fs = require('node:fs');
  const a = fs.readFileSync(new URL('../public/favicon.ico', import.meta.url));
  const b = fs.readFileSync(new URL('../public/icon-512.png', import.meta.url));
  expect(Buffer.compare(a, b)).toBe(0);
  expect([...a.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
});

test('find_place goes through the SEARCH service binding when there is one, not the public fetch', async () => {
  const seen = [];
  const env = { SEARCH: { fetch: async (u) => { seen.push(String(u)); return new Response(JSON.stringify({ places: [{ name: 'Maribor', lat: 46.55, lon: 15.64 }] }), { headers: { 'content-type': 'application/json' } }); } } };
  const publicFetch = async () => { throw new Error('public fetch must not be used for search'); };
  const r = await handle(new Request('https://maps.flisk.si/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'find_place', arguments: { q: 'Maribor' } } }) }), env, { fetch: publicFetch });
  const j = await r.json();
  expect(j.result.isError).toBeFalsy();
  expect(seen[0]).toContain('/api/places?q=Maribor');
});
