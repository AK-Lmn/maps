import { describe, expect, test } from 'bun:test';
import { handle, mapPage, weatherOf } from '../src/index.js';
const T = require('../public/trips.js');

const breda = { lat: 51.589, lon: 4.776 };
const base = { from: breda, date: '2026-12-05', adults: 2, kids: [3, 7], weather: 'cloud', want: [] };
const names = (r) => r.fits.map((p) => p.id);

describe('day out ideas', () => {
  test('every place has the facts the rules need', () => {
    for (const p of T.PLACES) {
      expect(['indoor', 'mixed', 'outdoor']).toContain(p.setting);
      expect(Number.isFinite(p.lat) && Number.isFinite(p.lon)).toBe(true);
      expect(p.tags.length).toBeGreaterThan(0);
      for (const t of p.tags) expect(T.INTERESTS.map((i) => i[0])).toContain(t);
    }
  });
  test('rain hides outdoor-only places and says why', () => {
    const r = T.recommend({ ...base, weather: 'rain' });
    expect(names(r)).not.toContain('beekse-bergen');
    expect(r.hidden.find((p) => p.id === 'beekse-bergen').why).toBe('Outdoors, and rain is forecast');
    expect(names(T.recommend(base))).toContain('beekse-bergen');
  });
  test('the ice rink is open in its season, first in the list, and hidden after it', () => {
    expect(names(T.recommend(base))[0]).toBe('bergs-winterparadijs');
    const after = T.recommend({ ...base, date: '2027-02-01' });
    expect(after.hidden.find((p) => p.id === 'bergs-winterparadijs').why).toBe('Closed for the season since 3 Jan');
    expect(T.recommend({ ...base, date: '2026-11-01' }).hidden.find((p) => p.id === 'bergs-winterparadijs').why).toBe('Opens 27 Nov');
  });
  test('a place for older children is left out when the youngest is too young', () => {
    const places = [...T.PLACES, { id: 'x', name: 'X', kind: 'Escape room', lat: 51.6, lon: 4.8, setting: 'indoor', minAge: 12, tags: ['museum'] }];
    const r = T.recommend(base, places);
    expect(r.hidden.find((p) => p.id === 'x').why).toBe('For ages 12+, the youngest is 3');
    expect(T.recommend({ ...base, kids: [] }, places).fits.map((p) => p.id)).toContain('x');
  });
  test('picking swimming leaves the pool in Klundert', () => {
    expect(names(T.recommend({ ...base, want: ['swimming'] }))).toEqual(['niervaert']);
  });
  test('nearest first, and rain puts indoor places ahead', () => {
    const r = T.recommend({ ...base, want: ['swimming', 'museum', 'rides', 'playground'], weather: 'rain' });
    expect(r.fits[0].setting).toBe('indoor');
    const dry = T.recommend({ ...base, want: ['swimming', 'museum', 'rides', 'playground'], weather: 'sun' });
    expect(dry.fits.map((p) => p.km)).toEqual([...dry.fits.map((p) => p.km)].sort((a, b) => a - b));
  });
  test('the trampoline park in Roosendaal is for ages 6 and up', () => {
    const tramp = { ...base, kids: [6], want: ['active'], date: '2026-12-05' };
    expect(names(T.recommend(tramp))).toContain('funzone-roosendaal-trampoline');
    const small = T.recommend({ ...tramp, kids: [3, 7] });
    expect(names(small)).not.toContain('funzone-roosendaal-trampoline');
    expect(small.hidden.find((p) => p.id === 'funzone-roosendaal-trampoline').why).toBe('For ages 6+, the youngest is 3');
    expect(names(small)).toEqual(expect.arrayContaining(['funzone-breda', 'monkey-town-breda']));
  });
  test('opening hours for the day, holidays and closed days', () => {
    expect(T.hoursOn(T.PLACES.find((p) => p.id === 'monkey-town-breda'), '2026-12-05')).toEqual({ open: '09:00–18:00' });
    expect(T.hoursOn(T.PLACES.find((p) => p.id === 'monkey-town-breda'), '2026-12-24')).toEqual({ open: '09:00–17:00', holiday: true });
    const xmas = T.recommend({ ...base, date: '2026-12-25' });
    expect(xmas.hidden.find((p) => p.id === 'monkey-town-breda').why).toBe('Closed on 25 Dec');
    const tue = T.recommend({ ...base, date: '2026-12-08' }); // a Tuesday
    expect(tue.hidden.find((p) => p.id === 'kleine-biesbosch').why).toBe('Closed on Tuesdays');
    expect(tue.hidden.find((p) => p.id === 'miniworld').why).toBe('Closed on Tuesdays');
    expect(T.recommend({ ...base, date: '2027-02-01' }).hidden.find((p) => p.id === 'miniworld').why).toBe('Closed while it moves, 4 Jan to 29 Mar');
    expect(T.hoursOn(T.PLACES.find((p) => p.id === 'funzone-roosendaal-trampoline'), '2026-12-08')).toEqual({ open: '15:00–18:00, 19:00–20:00' });
  });
  test('the card says the hours that day, or to check the website', () => {
    const r = T.recommend({ ...base, date: '2026-12-05' });
    const card = (id) => T.badges(r.fits.find((p) => p.id === id), 'cloud').map((b) => b.text);
    expect(card('monkey-town-breda')).toContain('Open 09:00–18:00');
    expect(card('efteling')).toContain('Hours: check their website');
    const map = T.recommend(base, [{ id: 'osm-n1', osm: 'N1', name: 'Speeltuin', kind: 'Playground', lat: 51.59, lon: 4.77, setting: 'outdoor', minAge: 0, tags: ['playground'] }]);
    expect(T.badges(map.fits[0], 'cloud').map((b) => b.text).join()).not.toContain('Hours');
  });
  test('the place OpenStreetMap calls De Belhamel is De Kleine Biesbosch', () => {
    expect(T.known({ name: 'Recreatieparadijs De Belhamel', lat: 51.71017, lon: 4.71291 })?.id).toBe('kleine-biesbosch');
    expect(T.known({ name: 'Dropped pin', lat: 51.7102, lon: 4.7129 })?.id).toBe('kleine-biesbosch');
    expect(T.known({ name: 'Efteling', lat: 46, lon: 14 })).toBeNull();
  });
  test('forecast codes', () => {
    expect(weatherOf(0, 5)).toBe('sun');
    expect(weatherOf(3, 20)).toBe('cloud');
    expect(weatherOf(3, 70)).toBe('rain');
    expect(weatherOf(61, 10)).toBe('rain');
    expect(weatherOf(undefined)).toBe('unknown');
  });
});

describe('/api/weather', () => {
  let asked = '';
  const deps = (body, ok = true) => ({ cache: null, fetch: async (u) => ((asked = String(u)), ok ? Response.json(body) : new Response('no', { status: 400 })) });
  const get = (p, d) => handle(new Request(`https://maps.flisk.si${p}`), {}, d);
  test('asks Open-Meteo for that day and answers in three words', async () => {
    const r = await get('/api/weather?lat=51.589&lon=4.776&date=2026-12-05', deps({ daily: { weather_code: [61], precipitation_probability_max: [80], temperature_2m_max: [6.4] } }));
    expect(asked).toContain('api.open-meteo.com/v1/forecast?latitude=51.6&longitude=4.8');
    expect(asked).toContain('start_date=2026-12-05');
    expect(await r.json()).toEqual({ date: '2026-12-05', weather: 'rain', rain: 80, tmax: 6 });
  });
  test('too far ahead is unknown, bad input is a 400', async () => {
    expect((await (await get('/api/weather?lat=51&lon=4&date=2027-06-01', deps(null, false))).json()).weather).toBe('unknown');
    expect((await get('/api/weather?lat=x&lon=4&date=2026-12-05', deps({}))).status).toBe(400);
  });
  test('the page loads the day out scripts and button', () => {
    const h = mapPage({ self: 's', search: 'https://search.flisk.si', chat: 'c' });
    expect(h).toContain('id="dayout"');
    expect(h).toContain('<script src="/trips.js"></script>');
  });
});

describe('real places from the map', () => {
  const { shapeElement, shapeAll, overpassQuery } = T;
  const el = (tags, id = 1, type = 'node', lat = 51.7, lon = 4.7) => ({ type, id, lat, lon, tags });
  test('pools: covered is indoor, an outdoor pool is outdoor, a private pool is not a day out', () => {
    expect(shapeElement(el({ leisure: 'swimming_pool', name: 'De Wellen', covered: 'yes' }))).toMatchObject({ kind: 'Swimming pool', tags: ['swimming'], setting: 'indoor', osm: 'N1' });
    expect(shapeElement(el({ leisure: 'swimming_pool', name: 'Wantijbad', covered: 'no' })).setting).toBe('outdoor');
    expect(shapeElement(el({ leisure: 'swimming_pool', name: 'Zwembad X' })).setting).toBe('unknown');
    expect(shapeElement(el({ leisure: 'swimming_pool', name: 'Tuin', access: 'private' }))).toBeNull();
  });
  test('sports centres: a pool or climbing hall stays, a tennis club does not', () => {
    expect(shapeElement(el({ leisure: 'sports_centre', name: 'De Hoge Devel', sport: 'swimming' }))).toMatchObject({ tags: ['swimming'], setting: 'indoor' });
    expect(shapeElement(el({ leisure: 'sports_centre', name: 'Klimbos Oosterhout', sport: 'climbing' })).setting).toBe('outdoor');
    expect(shapeElement(el({ leisure: 'sports_centre', name: 'Tennisclub', sport: 'tennis' }))).toBeNull();
  });
  test('indoor play, playgrounds, petting farms, ages', () => {
    expect(shapeElement(el({ leisure: 'indoor_play', name: 'Monkey Town' }))).toMatchObject({ kind: 'Indoor playground', setting: 'indoor' });
    expect(shapeElement(el({ leisure: 'playground', name: 'Speeltuin West' })).setting).toBe('outdoor');
    expect(shapeElement(el({ tourism: 'zoo', zoo: 'petting_zoo', name: 'Kinderboerderij' })).kind).toBe('Petting farm');
    expect(shapeElement(el({ leisure: 'trampoline_park', name: 'Jump', min_age: '4' })).minAge).toBe(4);
    expect(shapeElement(el({ leisure: 'playground' }))).toBeNull();
  });
  test('a pool tagged twice (building and basin) is one place', () => {
    const j = { elements: [el({ leisure: 'sports_centre', name: 'Zwembad De Lockhorst', sport: 'swimming' }, 1, 'way'), el({ leisure: 'swimming_pool', name: 'De Lockhorst' }, 2, 'way', 51.7005, 4.7005)] };
    expect(shapeAll(j)).toHaveLength(1);
  });
  test('playgrounds are asked for nearby only, the rest in the whole radius', () => {
    const q = overpassQuery(51.7, 4.7, 50);
    expect(q).toContain('around:50000,51.7,4.7)[leisure~');
    expect(q).toContain('around:15000,51.7,4.7)[leisure=playground]');
  });
  test('a map place that is one of ours takes our facts and name', () => {
    const m = shapeElement(el({ leisure: 'playground', name: 'Recreatieparadijs De Belhamel' }, 9, 'node', 51.71017, 4.71291));
    const all = T.merge([m, shapeElement(el({ leisure: 'indoor_play', name: 'Monkey Town' }))]);
    expect(all.find((p) => p.id === 'kleine-biesbosch')).toMatchObject({ checked: true, osm: 'N9', setting: 'mixed' });
    expect(all.filter((p) => p.id === 'kleine-biesbosch')).toHaveLength(1);
    expect(all.some((p) => p.name === 'Monkey Town')).toBe(true);
  });
  test('places outside the radius are not suggested; rain ranks indoor before not-known', () => {
    const places = T.merge([shapeElement(el({ leisure: 'swimming_pool', name: 'Far pool', covered: 'yes' }, 3, 'node', 52.5, 4.7)), shapeElement(el({ leisure: 'swimming_pool', name: 'Unknown pool' }, 4)), shapeElement(el({ leisure: 'swimming_pool', name: 'Covered pool', covered: 'yes' }, 5, 'node', 51.65, 4.7))]);
    const r = T.recommend({ ...base, km: 25, weather: 'rain', want: ['swimming'] }, places);
    expect(r.fits.map((p) => p.name)).not.toContain('Far pool');
    expect(r.fits.findIndex((p) => p.name === 'Covered pool')).toBeLessThan(r.fits.findIndex((p) => p.name === 'Unknown pool'));
  });
});

test('the page may ask Overpass, and nothing else new', () => {
  const { csp } = require('../src/index.js');
  expect(csp('https://s')).toContain("connect-src 'self' https://s https://unpkg.com https://overpass-api.de https://overpass.private.coffee https://maps.mail.ru https://tiles.openfreemap.org");
});

describe('place tiles', () => {
  test('a point is in one half-degree tile, named by its corner', () => {
    expect(T.cellOf(51.71, 4.71)).toBe('51.5_4.5');
    expect(T.cellOf(52.0, 5.0)).toBe('52.0_5.0');
  });
  test('a circle near a tile corner touches every tile it reaches, and no more', () => {
    expect(T.cellsAround(51.71, 4.71, 5).sort()).toEqual(['51.5_4.5']);
    expect(T.cellsAround(51.98, 4.98, 10).sort()).toEqual(['51.5_4.5', '51.5_5.0', '52.0_4.5', '52.0_5.0']);
    expect(T.cellsAround(51.71, 4.71, 50).length).toBeGreaterThanOrEqual(6);
  });
  test('the built tiles, when present, cover their region and hold shaped places', async () => {
    const { existsSync, readFileSync } = require('node:fs');
    const at = new URL('../public/places/nl/index.json', import.meta.url);
    if (!existsSync(at)) return;
    const idx = JSON.parse(readFileSync(at, 'utf8'));
    expect(T.inBox(idx.bbox, 51.71, 4.71)).toBe(true);
    const tile = JSON.parse(readFileSync(new URL(`../public/places/nl/${T.cellOf(51.71, 4.71)}.json`, import.meta.url), 'utf8'));
    expect(tile.some((p) => p.name === 'Recreatieparadijs De Belhamel')).toBe(true);
    for (const p of tile) expect(['indoor', 'outdoor', 'unknown']).toContain(p.setting);
  });
});

describe('the world', () => {
  const { shapeElement } = T;
  const el = (tags, id = 1, type = 'relation', lat = 36.1, lon = -112.1) => ({ type, id, center: { lat, lon }, tags });
  test('a national park and a sight with a Wikidata item are day outs; an unknown statue is not', () => {
    expect(shapeElement(el({ boundary: 'national_park', name: 'Grand Canyon National Park' }))).toMatchObject({ kind: 'National park', tags: ['sights'], setting: 'outdoor', osm: 'R1' });
    expect(shapeElement(el({ tourism: 'attraction', name: 'Hoover Dam', wikidata: 'Q162436' }, 2, 'way'))).toMatchObject({ kind: 'Sight', setting: 'unknown' });
    expect(shapeElement(el({ tourism: 'attraction', name: 'Statue of a dog' }, 3, 'node'))).toBeNull();
    expect(shapeElement(el({ boundary: 'protected_area', protect_class: '2', name: 'Zion National Park' })).kind).toBe('National park');
    expect(T.INTERESTS.map((i) => i[0])).toContain('sights');
  });
  test('a circle reaches into a region box it overlaps but does not contain its centre', () => {
    const box = [50.7, 3.3, 53.6, 7.3]; // roughly the Netherlands
    expect(T.boxNear(box, 50.6, 4.4, 25)).toBe(true); // Brussels area, 25 km
    expect(T.boxNear(box, 48.85, 2.35, 50)).toBe(false); // Paris
  });
});

describe('nightly world run', async () => {
  const { leaves, order } = await import('../scripts/places-world.js');
  const f = (id, parent, extra = {}) => ({ properties: { id, name: id, parent, urls: { pbf: `https://x/${id}.osm.pbf` }, ...extra } });
  const feats = [f('europe'), f('netherlands', 'europe'), f('noord-brabant', 'netherlands'), f('belgium', 'europe'), f('north-america'), f('us', 'north-america', { special_regions: ['us-west'] }), f('us-west', 'north-america'), f('utah', 'us'), f('africa'), f('kenya', 'africa')];
  test('regions are the extracts not split further, without the overlapping special ones', () => {
    expect(leaves(feats).map((r) => r.id).sort()).toEqual(['belgium', 'kenya', 'noord-brabant', 'utah']);
    expect(leaves(feats).find((r) => r.id === 'utah').top).toBe('north-america');
  });
  test('never built first, Europe first; then the oldest once older than 90 days', () => {
    const all = leaves(feats);
    expect(order(all, {}).map((r) => r.id)).toEqual(['belgium', 'noord-brabant', 'utah', 'kenya']);
    const built = { belgium: { built: '2026-01-01' }, 'noord-brabant': { built: '2026-11-01' }, utah: { built: '2025-12-01' } };
    expect(order(all, built, '2026-11-29').map((r) => r.id)).toEqual(['kenya', 'utah', 'belgium']);
  });
});

describe('/places/w/', () => {
  const get = (p, d) => handle(new Request(`https://maps.flisk.si${p}`), {}, d);
  test('serves a tile from the places branch', async () => {
    let asked = '';
    const r = await get('/places/w/utah/36.0_-112.5.json', { cache: null, fetch: async (u) => ((asked = String(u)), new Response('[]')) });
    expect(asked).toBe('https://raw.githubusercontent.com/flisk-sh/maps/places/utah/36.0_-112.5.json');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('application/json');
  });
  test('only place file names, and a region not built yet is a 404', async () => {
    const no = { cache: null, fetch: async () => new Response('nope', { status: 404 }) };
    expect((await get('/places/w/../secret.json', no)).status).toBe(404);
    expect((await get('/places/w/utah/x.json', no)).status).toBe(404);
    expect((await get('/places/w/index.json', no)).status).toBe(404);
  });
});

describe('winter and outdoor pools', () => {
  const winter = { ...base, date: '2026-12-05', want: ['swimming'] };
  test('De Bosselaar is an outdoor pool, left out in winter and suggested in summer', () => {
    expect(T.recommend(winter).hidden.find((p) => p.id === 'bosselaar').why).toBe('Outdoor pool, open May to Aug');
    expect(names(T.recommend({ ...winter, date: '2027-07-10', weather: 'sun' }))).toContain('bosselaar');
    expect(T.known({ name: 'De Bosselaar', lat: 51.63928, lon: 4.60679 })?.id).toBe('bosselaar');
  });
  test('any outdoor pool from the map waits for summer; south of the tropics summer is December', () => {
    const pool = (lat) => T.shapeElement({ type: 'node', id: lat, lat, lon: 4.6, tags: { leisure: 'swimming_pool', name: 'Buitenbad X', covered: 'no' } });
    expect(T.recommend(winter, [pool(51.6)]).hidden[0].why).toBe('Outdoor pool, open May to Sep');
    expect(T.recommend({ ...winter, from: { lat: -33.9, lon: 4.6 } }, [pool(-33.9)]).fits).toHaveLength(1);
    expect(T.recommend({ ...winter, from: { lat: 5, lon: 4.6 } }, [pool(5)]).fits).toHaveLength(1);
  });
});

describe('/api/icon', () => {
  const get = (p, f) => handle(new Request(`https://maps.flisk.si${p}`), {}, { cache: null, fetch: f });
  test('a site with no icon is a plain 404, so the emoji shows', async () => {
    const r = await get('/api/icon?host=klimhal.nl', async () => new Response('png', { status: 404, headers: { 'content-type': 'image/png' } }));
    expect(r.status).toBe(404);
  });
  test('an icon passes through; a bad host is refused', async () => {
    let asked = '';
    const r = await get('/api/icon?host=efteling.com', async (u) => ((asked = String(u)), new Response('ico', { headers: { 'content-type': 'image/x-icon' } })));
    expect(asked).toBe('https://icons.duckduckgo.com/ip3/efteling.com.ico');
    expect(r.status).toBe(200);
    expect((await get('/api/icon?host=../x', async () => new Response('x'))).status).toBe(400);
  });
});

test('us/arizona is built as us-arizona', async () => {
  const { leaves } = await import('../scripts/places-world.js');
  const f = (id, parent) => ({ properties: { id, name: id, parent, urls: { pbf: `https://x/${id}.pbf` } } });
  expect(leaves([f('north-america'), f('us', 'north-america'), f('us/arizona', 'us')]).map((r) => r.id)).toEqual(['us-arizona']);
});

describe('visits pick the next regions', async () => {
  const { leaves, order } = await import('../scripts/places-world.js');
  const { visitKeys, fresh } = await import('../src/visits.js');
  const f = (id, parent, extra = {}) => ({ properties: { id, name: id, parent, urls: { pbf: `https://x/${id}.pbf` }, ...extra } });
  const all = leaves([f('europe'), f('belgium', 'europe', { 'iso3166-1:alpha2': ['BE'] }), f('north-america'), f('us', 'north-america', { 'iso3166-1:alpha2': ['US'] }), f('us/arizona', 'us', { 'iso3166-2': ['US-AZ'] }), f('us/utah', 'us', { 'iso3166-2': ['US-UT'] }), f('africa'), f('kenya', 'africa', { 'iso3166-1:alpha2': ['KE'] })]);
  test('a region gets the codes of everything it is in', () => {
    expect(all.find((r) => r.id === 'us-arizona').codes).toEqual(['US-AZ', 'US']);
  });
  test('visitors from Arizona put Arizona first, then the rest of the US, then the usual order', () => {
    expect(order(all, {}, '2026-11-29', { US: { n: 3 }, 'US-AZ': { n: 3 } }).map((r) => r.id)).toEqual(['us-arizona', 'us-utah', 'belgium', 'kenya']);
    expect(order(all, {}, '2026-11-29', {}).map((r) => r.id)).toEqual(['belgium', 'us-arizona', 'us-utah', 'kenya']);
  });
  test('a visit counts its country and region, never a bot, each once per ten minutes', () => {
    const req = (cf, ua = 'Mozilla/5.0') => Object.assign(new Request('https://maps.flisk.si/', { headers: { 'user-agent': ua } }), { cf });
    expect(visitKeys(req({ country: 'NL', regionCode: 'NB' }))).toEqual(['NL', 'NL-NB']);
    expect(visitKeys(req({ country: 'NL' }, 'Googlebot/2.1'))).toEqual([]);
    expect(visitKeys(req({}))).toEqual([]);
    expect(fresh(['ZZ'], 1e12)).toEqual(['ZZ']);
    expect(fresh(['ZZ'], 1e12 + 60e3)).toEqual([]);
  });
  test('the page counts the visit and /api/visits lists the counts', async () => {
    const added = [];
    const visits = { add: async (k) => void added.push(...k), list: async () => ({ NL: { n: 1, last: '2026-11-29' } }) };
    const r = Object.assign(new Request('https://maps.flisk.si/', { headers: { 'user-agent': 'Mozilla/5.0' } }), { cf: { country: 'BE', regionCode: 'VAN' } });
    await handle(r, {}, { visits });
    expect(added).toEqual(['BE', 'BE-VAN']);
    expect((await (await handle(new Request('https://maps.flisk.si/api/visits'), {}, { visits })).json()).visits.NL.n).toBe(1);
  });
});

describe('day out over HTTP and MCP', () => {
  const { readFileSync, existsSync } = require('node:fs');
  // The Netherlands tiles from disk, nothing built in the world yet, rain forecast.
  const deps = {
    cache: null,
    assets: async (path) => {
      const f = new URL(`../public${path}`, import.meta.url);
      return existsSync(f) ? new Response(readFileSync(f)) : new Response('no', { status: 404 });
    },
    fetch: async (u) => (String(u).includes('open-meteo') ? Response.json({ daily: { weather_code: [61], precipitation_probability_max: [90], temperature_2m_max: [6] } }) : new Response('no', { status: 404 })),
  };
  const get = (q) => handle(new Request(`https://maps.flisk.si/api/dayout?${q}`), { PUBLIC_ORIGIN: 'https://maps.flisk.si' }, deps);
  test('rain near Breda with a 3 and a 7 year old: indoor first, real map places, why some are left out', async () => {
    const d = await (await get('near=51.589,4.776&date=2026-12-05&kids=3,7&km=25')).json();
    expect(d.weather).toMatchObject({ weather: 'rain', rain: 90 });
    expect(d.coverage).toBe('built');
    expect(d.count).toBeGreaterThan(20);
    expect(d.places[0].setting).toBe('indoor');
    expect(d.places[0].map_url).toStartWith('https://maps.flisk.si/?place=');
    expect(d.left_out.some((p) => /rain|Outdoor pool/.test(p.why))).toBe(true);
  });
  test('want swimming in December leaves De Bosselaar out, and bad input is a 400 that says why', async () => {
    const d = await (await get('near=51.6,4.6&date=2026-12-05&want=swimming&km=10')).json();
    expect(d.places.every((p) => p.facts.length && p.kind.match(/pool|Water park|Swimming/i))).toBe(true);
    expect(d.left_out.find((p) => p.name === 'Buitenbad De Bosselaar')?.why).toBe('Outdoor pool, open May to Aug');
    expect((await (await get('near=51.6,4.6&km=7')).json()).error).toContain('km must be one of');
    expect((await get('near=51.6,4.6&want=golf')).status).toBe(400);
  });
  test('the plan_day_out tool answers in words and data', async () => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'plan_day_out', arguments: { near: '51.589,4.776', date: '2026-12-05', kids: [3, 7], want: ['playground'] } } };
    const r = await (await handle(new Request('https://maps.flisk.si/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { PUBLIC_ORIGIN: 'https://maps.flisk.si' }, deps)).json();
    expect(r.result.isError).toBeUndefined();
    expect(r.result.content[0].text).toStartWith('Day out near 51.589, 4.776 on Sat 5 Dec (rain, 90% chance of rain, up to 6°C) for 2 adults and children aged 3, 7, within 25 km');
    expect(r.result.structuredContent.places.length).toBeGreaterThan(0);
  });
});

describe('indoor only', () => {
  const places = T.merge([
    T.shapeElement({ type: 'node', id: 1, lat: 51.6, lon: 4.7, tags: { leisure: 'indoor_play', name: 'Monkey Town' } }),
    T.shapeElement({ type: 'node', id: 2, lat: 51.6, lon: 4.7, tags: { leisure: 'playground', name: 'Speeltuin West' } }),
    T.shapeElement({ type: 'node', id: 3, lat: 51.6, lon: 4.7, tags: { leisure: 'swimming_pool', name: 'Zwembad X' } }),
  ]);
  const opts = { ...base, date: '2026-12-05', weather: 'cloud', km: 25 };
  test('outdoor places are left out with the reason, not-known ones come after the indoor ones', () => {
    const r = T.recommend({ ...opts, indoor: true }, places);
    expect(r.fits.map((p) => p.name).filter((n) => ['Monkey Town', 'Speeltuin West', 'Zwembad X'].includes(n))).toEqual(['Monkey Town', 'Zwembad X']);
    expect(r.hidden.find((p) => p.name === 'Speeltuin West').why).toBe('Outdoors, and you asked for indoor');
    expect(T.recommend(opts, places).fits.map((p) => p.name)).toContain('Speeltuin West');
  });
  test('over HTTP and MCP: indoor=true, no outdoor place and no outdoor noise in the left-out list', async () => {
    const { readFileSync, existsSync } = require('node:fs');
    const deps = {
      cache: null,
      assets: async (path) => {
        const f = new URL(`../public${path}`, import.meta.url);
        return existsSync(f) ? new Response(readFileSync(f)) : new Response('no', { status: 404 });
      },
      fetch: async (u) => (String(u).includes('open-meteo') ? Response.json({ daily: { weather_code: [3], precipitation_probability_max: [5], temperature_2m_max: [8] } }) : new Response('no', { status: 404 })),
    };
    const get = (q) => handle(new Request(`https://maps.flisk.si/api/dayout?${q}`), { PUBLIC_ORIGIN: 'https://maps.flisk.si' }, deps);
    const all = await (await get('near=51.589,4.776&date=2026-12-05&kids=5&limit=30')).json();
    const d = await (await get('near=51.589,4.776&date=2026-12-05&kids=5&limit=30&indoor=true')).json();
    expect(all.places.some((p) => p.setting === 'outdoor')).toBe(true);
    expect(d.indoor).toBe(true);
    expect(d.places.length).toBeGreaterThan(5);
    expect(d.places.every((p) => p.setting !== 'outdoor')).toBe(true);
    expect(d.left_out.every((p) => p.why !== 'Outdoors, and you asked for indoor')).toBe(true);
    const mcp = await (await handle(new Request('https://maps.flisk.si/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'plan_day_out', arguments: { near: '51.589,4.776', indoor: true, date: '2026-12-05' } } }) }), { PUBLIC_ORIGIN: 'https://maps.flisk.si' }, deps)).json();
    expect(mcp.result.structuredContent.places.every((p) => p.setting !== 'outdoor')).toBe(true);
  });
});
