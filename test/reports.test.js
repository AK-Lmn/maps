import { describe, expect, test } from 'bun:test';
import { ReportBook, parseReport } from '../src/reports.js';
import { handle, shapeRoute } from '../src/index.js';
const nav = require('../public/nav.js');

const memory = () => {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v) };
};
const SELF = 'https://maps.flisk.si';

describe('report book', () => {
  test('only the four kinds at real places are accepted', () => {
    expect(parseReport({ kind: 'closed', lat: '46.05', lon: 14.5 })).toEqual({ kind: 'closed', lat: 46.05, lon: 14.5 });
    expect(parseReport({ kind: 'pothole', lat: 46, lon: 14 })).toBeNull();
    expect(parseReport({ kind: 'closed', lat: 99, lon: 14 })).toBeNull();
    expect(parseReport({ kind: 'closed' })).toBeNull();
  });
  test('a report expires', async () => {
    let t = 1e12;
    const b = new ReportBook(memory(), () => t);
    await b.add({ kind: 'blocked', lat: 46, lon: 14 });
    expect((await b.list()).length).toBe(1);
    t += 3 * 3600e3 + 1;
    expect((await b.list()).length).toBe(0);
  });
  test('the same spot again is a confirmation, a far one is a new report', async () => {
    const b = new ReportBook(memory());
    await b.add({ kind: 'closed', lat: 46, lon: 14 });
    const again = await b.add({ kind: 'closed', lat: 46.0001, lon: 14 });
    expect(again.report.n).toBe(2);
    await b.add({ kind: 'closed', lat: 46.01, lon: 14 });
    expect((await b.list()).length).toBe(2);
  });
  test('one sender gets ten reports an hour', async () => {
    const b = new ReportBook(memory());
    for (let i = 0; i < 10; i++) expect((await b.add({ kind: 'works', lat: 40 + i, lon: 14 }, 'me')).report).toBeTruthy();
    expect((await b.add({ kind: 'works', lat: 60, lon: 14 }, 'me')).error).toBeTruthy();
    expect((await b.add({ kind: 'works', lat: 61, lon: 14 }, 'you')).report).toBeTruthy();
  });
});

describe('/api/reports', () => {
  const env = { PUBLIC_ORIGIN: SELF };
  const post = (deps, body, origin = SELF) => handle(new Request(`${SELF}/api/reports`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, deps);
  test('send one, then it is listed', async () => {
    const deps = { reports: new ReportBook(memory()) };
    expect((await post(deps, { kind: 'closed', lat: 46.05, lon: 14.5 })).status).toBe(201);
    const j = await (await handle(new Request(`${SELF}/api/reports`), env, deps)).json();
    expect(j.reports.map((r) => r.kind)).toEqual(['closed']);
    expect(j.reports[0].until).toBeUndefined();
  });
  test('only maps.flisk.si may send, and only good reports', async () => {
    const deps = { reports: new ReportBook(memory()) };
    expect((await post(deps, { kind: 'closed', lat: 46, lon: 14 }, 'https://evil.example')).status).toBe(403);
    expect((await post(deps, { kind: 'nope', lat: 46, lon: 14 })).status).toBe(400);
  });
  test('without storage the list is empty, not an error', async () => {
    const j = await (await handle(new Request(`${SELF}/api/reports`), env, {})).json();
    expect(j.reports).toEqual([]);
  });
});

describe('reports on a route', () => {
  const route = { distance: 2000, geometry: { coordinates: [[14.0, 46.0], [14.0128, 46.0], [14.0256, 46.0]] }, steps: [] };
  test('only reports on the line count, in route order', () => {
    const hits = nav.onRoute(route, [{ id: 'a', lon: 14.02, lat: 46.0 }, { id: 'b', lon: 14.005, lat: 46.0001 }, { id: 'far', lon: 14.01, lat: 46.01 }]);
    expect(hits.map((h) => h.id)).toEqual(['b', 'a']);
  });
});

test('alternatives are shaped like the main route', () => {
  const r = (d) => ({ distance: d, duration: d / 10, geometry: { coordinates: [] }, legs: [{ steps: [{ distance: 0, maneuver: { type: 'arrive', location: [1, 1] } }] }] });
  const j = { code: 'Ok', routes: [r(100), r(120)] };
  expect(shapeRoute(j, 1).distance).toBe(120);
  expect(shapeRoute(j, 5)).toBeNull();
});

describe('war zones', () => {
  const at = (lon, lat) => ({ geometry: { coordinates: [[lon, lat], [lon + 0.1, lat]] } });
  test('a route in Ukraine gets the warning, one in Slovenia does not', () => {
    expect(nav.warZone(at(30.52, 50.45))).toBe('Ukraine');
    expect(nav.warZone(at(14.5, 46.05))).toBeNull();
  });
  test('a route from Poland into Ukraine is caught at its far end', () => {
    expect(nav.warZone({ geometry: { coordinates: [[21.0, 52.2], [24.0, 49.8]] } })).toBe('Ukraine');
  });
});
