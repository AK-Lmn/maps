// Day out ideas on the server: the same places and rules as the Day out panel (public/trips.js, public/dayout.js),
// for GET /api/dayout and the plan_day_out MCP tool. Places come from the built tiles: the Netherlands from the
// static files (public/places/nl/), the rest of the world from the places branch (worldPlaces in src/index.js).
import '../public/trips.js';

const T = globalThis.FliskTrips;
// Asked for indoor, every outdoor place is out: that is the point, not news worth listing.
const OUTDOOR_WHY = 'Outdoors, and you asked for indoor';
const WEATHERS = ['sun', 'cloud', 'rain'];
const fmt = (n) => String(Math.round(n * 1e5) / 1e5);

// Query or tool arguments -> clean options, or { error }. near is resolved by the caller.
export function dayOutOptions(a, today = new Date().toISOString().slice(0, 10)) {
  const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
  const date = String(a.date || today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { error: 'date must be YYYY-MM-DD' };
  const adults = a.adults === undefined || a.adults === '' ? 2 : Number(a.adults);
  if (!Number.isInteger(adults) || adults < 0 || adults > 20) return { error: 'adults must be a whole number from 0 to 20' };
  const kids = list(a.kids).map(Number);
  if (kids.length > 12 || kids.some((k) => !Number.isInteger(k) || k < 0 || k > 17)) return { error: 'kids are the children\'s ages, 0 to 17, for example "3,7"' };
  const km = a.km === undefined || a.km === '' ? 25 : Number(a.km);
  if (!T.RADII.includes(km)) return { error: `km must be one of ${T.RADII.join(', ')}` };
  const ids = T.INTERESTS.map((i) => i[0]);
  const want = list(a.want).map((w) => w.toLowerCase());
  const badWant = want.find((w) => !ids.includes(w));
  if (badWant) return { error: `"${badWant}" is not an interest; use any of: ${ids.join(', ')}` };
  const weather = a.weather ? String(a.weather).toLowerCase() : '';
  if (weather && !WEATHERS.includes(weather)) return { error: 'weather is sun, cloud or rain (leave it out to use the forecast)' };
  const indoor = a.indoor === true || ['1', 'true', 'yes'].includes(String(a.indoor ?? '').toLowerCase());
  const limit = a.limit === undefined || a.limit === '' ? 10 : Number(a.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) return { error: 'limit is 1 to 30' };
  return { date, adults, kids, km, want, weather, indoor, limit };
}

// The built places within km of a point, or null when no built tiles cover it.
export async function placesNear(lat, lon, km, { json }) {
  const local = await json('/places/nl/index.json');
  const world = await json('/places/w/index.json');
  const regions = [
    ...(local ? [{ base: '/places/nl/', bbox: local.bbox, cells: local.cells }] : []),
    ...Object.entries(world?.regions || {}).map(([id, r]) => ({ base: `/places/w/${id}/`, bbox: r.bbox })),
  ];
  const near = regions.filter((r) => T.boxNear(r.bbox, lat, lon, km));
  if (!near.some((r) => T.inBox(r.bbox, lat, lon))) return null;
  const want = T.cellsAround(lat, lon, km);
  const lists = await Promise.all(
    near.map(async (r) => {
      const cells = r.cells || (await json(`${r.base}index.json`))?.cells || [];
      const tiles = await Promise.all(cells.filter((c) => want.includes(c)).map((c) => json(`${r.base}${c}.json`)));
      return tiles.filter(Array.isArray).flat();
    }),
  );
  const seen = new Set();
  const from = { lat, lon };
  return lists.flat().filter((p) => !seen.has(p.id) && seen.add(p.id) && (p.tags[0] !== 'playground' || T.km(from, p) <= 15) && T.km(from, p) <= km);
}

// The chance of rain and the high from a forecast, when it has them.
const forecastFacts = (f) => ({ ...(Number.isFinite(f?.rain) ? { rain: f.rain } : {}), ...(Number.isFinite(f?.tmax) ? { tmax: f.tmax } : {}) });

const placeUrl = (self, p) => `${self}/?place=${fmt(p.lat)},${fmt(p.lon)}&name=${encodeURIComponent(p.name)}`;

// from: { name, lat, lon }; opts from dayOutOptions; deps: { json(path), forecast(lat, lon, date), self }.
export async function dayOut(from, opts, deps) {
  const [mapPlaces, forecast] = await Promise.all([placesNear(from.lat, from.lon, opts.km, deps), opts.weather ? null : deps.forecast(from.lat, from.lon, opts.date)]);
  const weather = opts.weather || forecast?.weather || 'unknown';
  const r = T.recommend({ from, km: opts.km, date: opts.date, adults: opts.adults, kids: opts.kids, weather, want: opts.want, indoor: opts.indoor }, T.merge(mapPlaces || []));
  const shape = (p) => ({
    name: p.name,
    kind: p.kind,
    km: p.km,
    setting: p.setting,
    min_age: p.minAge || 0,
    facts: T.badges(p, weather).map((b) => b.text),
    ...(p.why ? { why: p.why } : {}),
    ...(p.town ? { town: p.town } : {}),
    ...(p.hours ? { hours: p.hours } : {}),
    ...(p.note ? { note: p.note } : {}),
    ...(p.web ? { web: p.web } : {}),
    lat: p.lat,
    lon: p.lon,
    map_url: placeUrl(deps.self, p),
  });
  // Left out: only what was asked for (a pool closed for winter is no news to someone who wants a playground).
  const left = r.hidden.filter((p) => p.why !== 'Not what you picked' && p.why !== OUTDOOR_WHY && (!opts.want.length || p.tags.some((t) => opts.want.includes(t))));
  return {
    near: { name: from.name, lat: from.lat, lon: from.lon },
    date: opts.date,
    weather: { weather, ...(opts.weather ? { picked: true } : forecastFacts(forecast)) },
    group: { adults: opts.adults, kids: opts.kids },
    km: opts.km,
    want: opts.want,
    indoor: opts.indoor,
    coverage: mapPlaces ? 'built' : 'hand-checked only', // the nightly run has not reached this region yet
    count: r.fits.length,
    places: r.fits.slice(0, opts.limit).map(shape),
    left_out: left.slice(0, 8).map(shape),
    map_url: `${deps.self}/#map=11/${fmt(from.lat)}/${fmt(from.lon)}`,
    source: 'OpenStreetMap contributors (ODbL) and hand-checked facts; forecast by Open-Meteo',
  };
}

const DAY = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const SKY = { sun: 'sunny', cloud: 'cloudy', rain: 'rain', unknown: 'no forecast yet' };

// The answer as plain text, for the MCP tool.
export function dayOutText(d) {
  const who = [`${d.group.adults} adult${d.group.adults === 1 ? '' : 's'}`, ...(d.group.kids.length ? [`children aged ${d.group.kids.join(', ')}`] : [])].join(' and ');
  const sky = `${SKY[d.weather.weather]}${d.weather.rain !== undefined ? `, ${d.weather.rain}% chance of rain` : ''}${d.weather.tmax !== undefined ? `, up to ${d.weather.tmax}°C` : ''}`;
  const head = `Day out near ${d.near.name} on ${DAY(d.date)} (${sky}) for ${who}, within ${d.km} km: ${d.count} place${d.count === 1 ? '' : 's'} fit.`;
  const lines = d.places.map((p, i) => `${i + 1}. ${p.name} (${p.kind}${p.town ? `, ${p.town}` : ''}, ${p.km} km): ${p.facts.join(' · ')}. ${p.map_url}`);
  const left = d.left_out.length ? ['Left out:', ...d.left_out.map((p) => `- ${p.name}: ${p.why}`)] : [];
  const note = d.coverage === 'built' ? [] : ['Map places for this area are not built yet (a nightly job adds regions); only hand-checked places were considered.'];
  return [head, ...lines, ...left, ...note, `Map: ${d.map_url}`].join('\n');
}

export { T as trips };
