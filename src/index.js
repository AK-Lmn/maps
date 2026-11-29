// maps.flisk.si: a free map in the browser, like Google Maps, built on open data.
//   GET /            the map. ?q= searches on load, ?place=lat,lon&name=&address= opens a place, #map=zoom/lat/lon is the view.
//   GET /api/route   ?profile=car|bike|foot&from=lon,lat&to=lon,lat  ->  { distance, duration, geometry, steps }
//   GET /api/weather ?lat=&lon=&date=YYYY-MM-DD  ->  { weather: sun|cloud|rain|unknown, rain, tmax }, from Open-Meteo, cached
//   GET /.well-known/mcp-server-card.json  the MCP Server Card for /mcp (src/server-card.js), also at /.well-known/mcp/server-card.json.
//   POST /mcp        a read-only MCP server (JSON-RPC 2.0): get_directions, find_place, map_link, plan_day_out. Inputs there are lat,lon.
//   GET  /api/dayout day out ideas near a place for a group on a date (src/dayout.js).
//   GET /icon-512.png  the 512x512 icon (a static file in public/, made by scripts/make-icon.js).
// Static files (public/app.js, public/app.css) are served by the assets binding before this Worker runs.
// The search box is search.flisk.si/embed in a frame; places and "what is here" come from search.flisk.si's API.
// Map tiles: OpenFreeMap (free, no key). Satellite: Esri World Imagery. Routes: FOSSGIS OSRM (routing.openstreetmap.de).

import { handleMcp } from './mcp.js';
import { product, resolvePoint } from './mcp-tools.js';
import { SERVER_CARD_PATHS, serverCardJson } from './server-card.js';
import { dayOut, dayOutOptions } from './dayout.js';
import { bookFor, parseReport, Reports, KINDS } from './reports.js';

export { Reports };
import { Visits, visitKeys, fresh, visitsFor } from './visits.js';
export { Visits };

export const MAPLIBRE = {
  js: 'https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js',
  jsSri: 'sha384-GfxBM9x46BaAFxtCq39Fxir8fNZ4VDnwgfi6Kzi5/F1tAFsm0amuuV8kd+Pxzuf/',
  css: 'https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css',
  cssSri: 'sha384-Nq6PQ+9vJPvw7U/VfDELyrWoGQMsy0gi6QShhaSrGzkpF5KkM40csg2leky+YMTd',
};

const origins = (env) => ({
  self: String(env.PUBLIC_ORIGIN || 'https://maps.flisk.si').replace(/\/+$/, ''),
  search: String(env.SEARCH_ORIGIN || 'https://search.flisk.si').replace(/\/+$/, ''),
  chat: String(env.CHAT_ORIGIN || 'https://chat.flisk.si').replace(/\/+$/, ''),
});

export const csp = (search) =>
  [
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline' https://unpkg.com https://flisk.si https://flisk.sh",
    "style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    'worker-src blob:',
    'child-src blob:',
    // Place photos come from the place's own website (any host), Wikimedia and Commons: images only, scripts stay locked.
    "img-src 'self' data: blob: https:",
    // unpkg: DevTools fetches maplibre-gl.js.map from there; without it the console shows a CSP error.
    `connect-src 'self' ${search} https://unpkg.com https://overpass-api.de https://overpass.private.coffee https://maps.mail.ru https://tiles.openfreemap.org https://server.arcgisonline.com https://analytics.flisk.si https://flisk.sh`,
    `frame-src ${search}`,
    "frame-ancestors 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const jsonScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" fill="#ea4335"/><circle cx="12" cy="10" r="2.8" fill="#fff"/></svg>')}`;

export function mapPage({ self, search, chat, q = '' }) {
  const embed = `${search}/embed${q ? `?q=${encodeURIComponent(q)}` : ''}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>maps.flisk.si: a free map of the world</title><meta name="description" content="maps.flisk.si: search places, get directions by car, bike or on foot, see satellite images. Free, no sign-in, open data."><link rel="canonical" href="${esc(self)}/"><link rel="icon" href="${FAVICON}"><link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap"><link rel="stylesheet" href="${MAPLIBRE.css}" integrity="${MAPLIBRE.cssSri}" crossorigin="anonymous"><link rel="stylesheet" href="/app.css"></head><body>
<script src="https://flisk.si/assets/bar.js" data-product="Maps" data-icon="maps" data-accent="#ea4335" data-text="A free map: places, directions, satellite." defer></script>
<div id="app"><div id="map" role="region" aria-label="Map"></div>
<div id="side"><iframe id="sb" title="Search maps.flisk.si" src="${esc(embed)}" allow="clipboard-write"></iframe><div id="chips"><button id="dayout" type="button" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20h18M5 20V10l7-6 7 6v10"/><path d="M10 20v-5h4v5"/></svg>Day out ideas</button></div><section id="panel" hidden aria-live="polite"></section></div>
<div id="layers"><button id="layer" type="button" aria-label="Switch to satellite" title="Satellite"><span class="thumb sat"></span><span class="lbl">Satellite</span></button></div>
</div>
<script>window.FLISK_MAPS=${jsonScript({ self, search, chat })}</script>
<script src="${MAPLIBRE.js}" integrity="${MAPLIBRE.jsSri}" crossorigin="anonymous"></script>
<script src="/nav.js"></script>
<script src="/app.js"></script>
<script src="/trips.js"></script>
<script src="/dayout.js"></script></body></html>`;
}

const PROFILES = { car: 'routed-car', bike: 'routed-bike', foot: 'routed-foot' };

// "lon,lat" -> [lon, lat], or null when it is not a real coordinate.
export function lonLat(s) {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,2}(?:\.\d+)?)\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] : null;
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

// One OSRM step -> a short sentence: "Turn left onto Slovenska cesta", "Take exit 12 onto A1 towards Maribor".
export function stepText(s) {
  const m = s?.maneuver || {};
  const road = s?.name || s?.ref || '';
  const name = road ? ` onto ${s.name && s.ref ? `${s.name} (${s.ref})` : road}` : '';
  const toward = s?.destinations ? ` towards ${String(s.destinations).split(',')[0].split(':').pop().trim()}` : '';
  const mod = m.modifier ? ` ${m.modifier}` : '';
  if (s?.mode === 'ferry' && m.type !== 'arrive') return `Take the ferry${road ? ` ${road}` : ''}`;
  if (m.modifier === 'uturn' && m.type !== 'arrive' && m.type !== 'depart') return `Make a U-turn${name}`;
  switch (m.type) {
    case 'depart':
      return `Head ${m.bearing_after != null ? COMPASS[Math.round(m.bearing_after / 45) % 8] : 'out'}${road ? ` on ${road}` : ''}`;
    case 'arrive':
      return `Arrive at your destination${m.modifier === 'left' || m.modifier === 'right' ? `, it is on your ${m.modifier}` : ''}`;
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
      return `${m.exit ? `At the roundabout, take exit ${m.exit}` : 'Enter the roundabout and take the exit'}${name}${toward}`;
    case 'exit roundabout':
    case 'exit rotary':
      return `Leave the roundabout${name}`;
    case 'on ramp':
    case 'off ramp':
      return `Take the ${m.modifier ? `${m.modifier} ` : ''}ramp${s?.exits ? ` to exit ${s.exits}` : ''}${name}${toward}`;
    case 'merge':
      return `Merge${mod}${name}${toward}`;
    case 'fork':
      return `Keep${mod} at the fork${name}${toward}`;
    case 'end of road':
      return `At the end of the road, turn${mod}${name}`;
    case 'continue':
    case 'new name':
      return `Continue${mod === ' straight' ? '' : mod}${name}${toward}`;
    default:
      return `${m.modifier === 'straight' ? 'Go straight' : `Turn${mod}`}${name}${toward}`;
  }
}

const MAX_STEPS = 2000;

// The route a client needs to navigate: the line, and per step its sentence, length, kind of turn and where it is.
export function shapeRoute(j, which = 0) {
  const r = j?.routes?.[which];
  if (j?.code !== 'Ok' || !r) return null;
  const steps = (r.legs || [])
    .flatMap((l) => l.steps || [])
    .filter((s) => s.maneuver?.type === 'arrive' || s.maneuver?.type === 'depart' || s.distance > 0) // OSRM's zero-length "turns" are noise
    .map((s) => ({
      text: stepText(s),
      distance: Math.round(s.distance || 0),
      type: s.maneuver?.type || 'turn',
      mod: s.maneuver?.modifier || '',
      lon: s.maneuver?.location?.[0],
      lat: s.maneuver?.location?.[1],
      ...(s.maneuver?.exit ? { exit: s.maneuver.exit } : {}),
      ...(s.mode === 'ferry' ? { ferry: true } : {}),
    }))
    .filter((s) => s.text);
  return { distance: Math.round(r.distance), duration: Math.round(r.duration), geometry: r.geometry, steps: steps.slice(0, MAX_STEPS), ...(steps.length > MAX_STEPS ? { stepsCut: steps.length - MAX_STEPS } : {}) };
}

const json = (data, status = 200, cache = 0) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': cache ? `public, max-age=${cache}` : 'no-store' } });

async function route(url, { fetch = globalThis.fetch, cache = globalThis.caches?.default } = {}) {
  const profile = PROFILES[url.searchParams.get('profile')] ? url.searchParams.get('profile') : 'car';
  const a = lonLat(url.searchParams.get('from'));
  const b = lonLat(url.searchParams.get('to'));
  if (!a || !b) return json({ error: 'add ?from=lon,lat&to=lon,lat' }, 400);
  const upstream = `https://routing.openstreetmap.de/${PROFILES[profile]}/route/v1/driving/${a.join(',')};${b.join(',')}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const key = new Request(`https://maps.flisk.si/cache/route/v3/${profile}/${a.join(',')};${b.join(',')}`);
  try {
    const hit = await cache?.match(key);
    if (hit) return json(await hit.json(), 200, 3600);
  } catch {}
  let shaped = null;
  try {
    const r = await fetch(upstream, { headers: { 'user-agent': 'flisk-maps/1.0 (+https://maps.flisk.si)', accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const body = await r.json();
      shaped = shapeRoute(body);
      // Other ways, for short trips only (a long trip's alternatives would triple the answer).
      const alts = shaped && shaped.distance < 300000 ? [1, 2].map((i) => shapeRoute(body, i)).filter(Boolean) : [];
      if (alts.length) shaped.alts = alts;
    }
  } catch {}
  if (!shaped) return json({ error: 'no route between these points' }, 404);
  try {
    await cache?.put(key, new Response(JSON.stringify(shaped), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } }));
  } catch {}
  return json(shaped, 200, 3600);
}

// Open-Meteo's daily forecast -> sun | cloud | rain. WMO codes: 0-1 clear, 2-3 cloud, 45-48 fog, 51-67 and 80-82 rain,
// 71-77 and 85-86 snow, 95-99 thunder. A high chance of rain counts as rain whatever the code.
export function weatherOf(code, rainChance) {
  if (!Number.isFinite(code)) return 'unknown';
  if ((Number.isFinite(rainChance) && rainChance >= 50) || code >= 51) return 'rain';
  return code <= 1 ? 'sun' : 'cloud';
}

// The day's forecast for a day out (Open-Meteo, free, no key; it forecasts 16 days ahead). Cached for 3 hours per
// place (rounded to ~10 km) and day, so a group changing ages does not ask again.
// A place's site icon, from DuckDuckGo. When it has none, DuckDuckGo answers 404 with a grey placeholder image that a
// browser still shows; here that is a bare 404, so the page's <img> fails and the kind's emoji behind it shows instead.
export async function icon(url, { fetch = globalThis.fetch, cache = globalThis.caches?.default } = {}) {
  const host = String(url.searchParams.get('host') || '').toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) || host.length > 120) return new Response(null, { status: 400 });
  const key = new Request(`https://maps.flisk.si/cache/icon/v1/${host}`);
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
  } catch {}
  let out = new Response(null, { status: 404, headers: { 'cache-control': 'public, max-age=86400' } });
  try {
    const r = await fetch(`https://icons.duckduckgo.com/ip3/${host}.ico`, { signal: AbortSignal.timeout(5000) });
    const type = r.headers.get('content-type') || '';
    if (r.ok && type.startsWith('image/')) out = new Response(await r.arrayBuffer(), { headers: { 'content-type': type, 'cache-control': 'public, max-age=604800' } });
  } catch {
    return new Response(null, { status: 502 });
  }
  try {
    await cache?.put(key, out.clone());
  } catch {}
  return out;
}

// Day-out place tiles for the world: built every night into the repo's `places` branch (.github/workflows/places.yml),
// served from there and kept in the edge cache for a day. /places/w/index.json lists the regions built so far.
const PLACES_RAW = 'https://raw.githubusercontent.com/flisk-sh/maps/places/';
export async function worldPlaces(url, { fetch = globalThis.fetch, cache = globalThis.caches?.default } = {}) {
  const path = url.pathname.slice('/places/w/'.length);
  if (!/^([a-z0-9][a-z0-9-]{1,60}\/)?(index|-?\d{1,2}\.\d_-?\d{1,3}\.\d)\.json$/.test(path)) return json({ error: 'no such place file' }, 404);
  const key = new Request(`https://maps.flisk.si/cache/places/v1/${path}`);
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
  } catch {}
  let r;
  try {
    r = await fetch(PLACES_RAW + path, { headers: { 'user-agent': 'flisk-maps/1.0 (+https://maps.flisk.si)' }, signal: AbortSignal.timeout(8000) });
  } catch {
    return json({ error: 'places are not reachable now' }, 502);
  }
  if (!r.ok) return json({ error: r.status === 404 ? 'not built yet' : 'places are not reachable now' }, r.status === 404 ? 404 : 502);
  const out = new Response(await r.text(), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${path.endsWith('index.json') ? 3600 : 21600}`, 'access-control-allow-origin': '*' } });
  try {
    await cache?.put(key, out.clone());
  } catch {}
  return out;
}

export async function weather(url, { fetch = globalThis.fetch, cache = globalThis.caches?.default } = {}) {
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const date = String(url.searchParams.get('date') || '');
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'add ?lat=&lon=&date=YYYY-MM-DD' }, 400);
  const at = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  const key = new Request(`https://maps.flisk.si/cache/weather/v1/${at}/${date}`);
  try {
    const hit = await cache?.match(key);
    if (hit) return json(await hit.json(), 200, 1800);
  } catch {}
  let out = { date, weather: 'unknown' };
  try {
    const q = new URLSearchParams({ latitude: lat.toFixed(1), longitude: lon.toFixed(1), daily: 'weather_code,precipitation_probability_max,temperature_2m_max', timezone: 'auto', start_date: date, end_date: date });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { headers: { 'user-agent': 'flisk-maps/1.0 (+https://maps.flisk.si)', accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const d = (await r.json())?.daily || {};
      const code = d.weather_code?.[0];
      const rain = d.precipitation_probability_max?.[0];
      out = { date, weather: weatherOf(code, rain), ...(Number.isFinite(rain) ? { rain } : {}), ...(Number.isFinite(d.temperature_2m_max?.[0]) ? { tmax: Math.round(d.temperature_2m_max[0]) } : {}) };
    }
  } catch {}
  // "unknown" (too far ahead, or Open-Meteo is down) is not cached, so it is asked again next time.
  if (out.weather !== 'unknown') {
    try {
      await cache?.put(key, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=10800' } }));
    } catch {}
  }
  return json(out, 200, out.weather === 'unknown' ? 0 : 1800);
}

const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

// GET lists the live reports; POST {kind, lat, lon} adds one (from this site only).
async function reports(request, url, env, deps, self) {
  const book = deps.reports || bookFor(env);
  if (!book) return json({ reports: [], kinds: KINDS });
  try {
    if (request.method === 'GET') return json({ reports: await book.list(), kinds: KINDS }, 200, 20);
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, POST' } });
    if (request.headers.get('origin') !== self) return json({ error: 'reports can only be sent from maps.flisk.si' }, 403);
    const r = parseReport(await request.json().catch(() => null));
    if (!r) return json({ error: 'send {kind: closed|blocked|works|accident, lat, lon}' }, 400);
    const who = await sha(`${request.headers.get('cf-connecting-ip') || ''}|${env?.PUBLIC_ORIGIN || ''}`);
    const out = await book.add(r, who);
    return out.error ? json(out, 429) : json(out, 201);
  } catch {
    return json({ error: 'reports are unavailable right now' }, 503);
  }
}

// What the day-out rules need on the server (src/dayout.js): place files (the Netherlands from the static assets,
// the world from the places branch) and the forecast.
function dayOutDeps(env, deps, self) {
  const net = { fetch: deps.fetch || globalThis.fetch, cache: deps.cache === undefined ? globalThis.caches?.default : deps.cache };
  const read = async (r) => (r?.ok ? r.json().catch(() => null) : null);
  return {
    self,
    json: async (path) => {
      try {
        if (path.startsWith('/places/w/')) return await read(await worldPlaces(new URL(`https://maps.flisk.si${path}`), net));
        if (deps.assets) return await read(await deps.assets(path));
        return env.ASSETS ? await read(await env.ASSETS.fetch(new Request(`https://maps.flisk.si${path}`))) : null;
      } catch {
        return null;
      }
    },
    forecast: async (lat, lon, date) => read(await weather(new URL(`https://maps.flisk.si/api/weather?lat=${lat}&lon=${lon}&date=${date}`), net)),
  };
}

// GET /api/dayout?near=<place or lat,lon>&date=&adults=&kids=3,7&km=&want=swimming,rides&weather=&limit=
async function dayOutApi(url, ctx, deps) {
  const q = Object.fromEntries(url.searchParams);
  const opts = dayOutOptions(q);
  if (opts.error) return json({ error: opts.error }, 400);
  const from = await resolvePoint(ctx, 'near', q.near);
  if (from.error) return json({ error: from.error }, 400);
  return json(await dayOut(from, opts, deps), 200, 600);
}

export async function handle(request, env = {}, deps = {}) {
  const url = new URL(request.url);
  // search.flisk.si is a Worker on the same zone: a public fetch to it fails from here, so use the service binding when there is one.
  const searchFetch = deps.searchFetch || (env.SEARCH?.fetch ? (u, init) => env.SEARCH.fetch(u, init) : undefined);
  const mcpCtx = () => {
    const o = origins(env);
    return { fetch: deps.fetch || globalThis.fetch, searchFetch, cache: deps.cache === undefined ? globalThis.caches?.default : deps.cache, origins: o, route, lonLat, shapeRoute, dayOut: dayOutDeps(env, deps, o.self) };
  };
  if (url.pathname === '/mcp') return handleMcp(request, product, mcpCtx());
  // The MCP Server Card, so an agent can find /mcp from /.well-known without being told.
  if ((request.method === 'GET' || request.method === 'HEAD') && SERVER_CARD_PATHS.includes(url.pathname))
    return new Response(request.method === 'HEAD' ? null : serverCardJson(origins(env).self), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
  if (url.pathname === '/api/reports') return reports(request, url, env, deps, origins(env).self);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const o = origins(env);
  if (url.pathname === '/') {
    // Count the visitor's country and region for the nightly places run (src/visits.js); never holds the page up.
    const keys = fresh(visitKeys(request));
    const visits = deps.visits || visitsFor(env);
    if (keys.length && visits) {
      const add = visits.add(keys).catch(() => {});
      if (deps.ctx?.waitUntil) deps.ctx.waitUntil(add);
    }
    // An open place (?place=&name=) also fills the search box with its name, as after picking it.
    const q = String(url.searchParams.get('q') || (url.searchParams.get('place') ? url.searchParams.get('name') : '') || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    return new Response(mapPage({ ...o, q }), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp(o.search), 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'geolocation=(self)', 'cache-control': q ? 'no-store' : 'public, max-age=300' },
    });
  }
  if (url.pathname === '/api/route') return route(url, deps);
  if (url.pathname === '/api/weather') return weather(url, deps);
  if (url.pathname === '/api/icon') return icon(url, deps);
  if (url.pathname === '/api/dayout') {
    const ctx = mcpCtx();
    return dayOutApi(url, ctx, ctx.dayOut);
  }
  if (url.pathname === '/api/visits') {
    const visits = deps.visits || visitsFor(env);
    try {
      return json({ visits: visits ? await visits.list() : {} }, 200, 300);
    } catch {
      return json({ error: 'not available now' }, 503);
    }
  }
  if (url.pathname.startsWith('/places/w/')) return worldPlaces(url, deps);
  if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /$\nDisallow: /api/\n', { headers: { 'content-type': 'text/plain' } });
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
}

export default { fetch: (request, env, ctx) => handle(request, env, { ctx }) };
