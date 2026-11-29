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
