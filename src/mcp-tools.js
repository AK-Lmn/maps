// The maps.flisk.si MCP product: four read-only tools and two prompts. Nothing here writes anything.
// People write "lat,lon" (Google style); the HTTP API and OSRM take "lon,lat". Tool inputs are lat,lon and
// are swapped in exactly one place: `latLon()`.

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const PROFILES = ['car', 'bike', 'foot'];
const NUM = '-?\\d+(?:\\.\\d+)?';
const COORD_LIKE = new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`);

const out = (text, structured, isError = false) => ({ content: [{ type: 'text', text }], ...(structured ? { structuredContent: structured } : {}), ...(isError ? { isError: true } : {}) });
const bad = (text) => out(text, null, true);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

// "lat,lon" -> { lat, lon } (rounded like the API), or null when it is not a real coordinate pair.
export function latLon(s, lonLat) {
  if (!COORD_LIKE.test(String(s ?? ''))) return null;
  const [a, b] = String(s).split(',').map((x) => x.trim());
  const p = lonLat(`${b},${a}`); // swap: the API wants lon,lat
  return p ? { lat: p[1], lon: p[0] } : null;
}

import { dayOut, dayOutOptions, dayOutText, trips } from './dayout.js';

const fmt = (n) => String(Math.round(n * 1e5) / 1e5);
export const mapUrl = (self, { lat, lon, name, address }) => `${self}/?place=${fmt(lat)},${fmt(lon)}${name ? `&name=${encodeURIComponent(name)}` : ''}${address ? `&address=${encodeURIComponent(address)}` : ''}`;

async function searchPlaces(ctx, q, near) {
  const u = new URL(`${ctx.origins.search}/api/places`);
  u.searchParams.set('q', q);
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lon)) {
    u.searchParams.set('lat', String(near.lat));
    u.searchParams.set('lon', String(near.lon));
  }
  try {
    const r = await (ctx.searchFetch || ctx.fetch)(u.toString(), { headers: { accept: 'application/json', 'user-agent': 'flisk-maps-mcp/1.0 (+https://maps.flisk.si)' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    return (Array.isArray(j?.places) ? j.places : []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon) && p?.name);
  } catch {
    return null; // search is down or too slow
  }
}

// A coordinate pair or a place name -> { name, lat, lon, address? } or { error }.
export async function resolvePoint(ctx, label, value) {
  const v = str(value);
  if (!v) return { error: `Give "${label}" as a place name or as "lat,lon" coordinates.` };
  if (COORD_LIKE.test(v)) {
    const p = latLon(v, ctx.lonLat);
    return p ? { name: `${fmt(p.lat)}, ${fmt(p.lon)}`, bare: true, ...p } : { error: `"${label}" is not a valid "lat,lon" coordinate (latitude is -90 to 90, longitude -180 to 180): ${v}` };
  }
  const places = await searchPlaces(ctx, v);
  if (places === null) return { error: `Could not look up "${v}" right now. Try again, or give "${label}" as "lat,lon" coordinates.` };
  if (!places.length) return { error: `No place found for "${v}". Try a fuller name, or give "${label}" as "lat,lon" coordinates.` };
  const p = places[0];
  return { name: p.name, address: p.address || '', lat: p.lat, lon: p.lon };
}

const LAT_LON = 'Coordinates as "lat,lon" (latitude first), for example "46.0503,14.5069".';

const tools = [
  {
    name: 'get_directions',
    title: 'Get directions',
    description: 'Get directions between two places by car, bike or on foot: distance in metres, duration in seconds and the turn-by-turn steps. Each end is a place name (looked up with search.flisk.si) or "lat,lon" coordinates. Also returns a link that opens the destination on maps.flisk.si.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: `Where to start: a place name such as "Ljubljana castle", or coordinates. ${LAT_LON}` },
        to: { type: 'string', description: `Where to go: a place name or coordinates. ${LAT_LON}` },
        profile: { type: 'string', enum: PROFILES, default: 'car', description: 'How you travel: car (default), bike or foot.' },
        include_geometry: { type: 'boolean', default: false, description: 'Also return the full route line as GeoJSON. Large; leave off unless you need to draw it.' },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run(args, ctx) {
      const profile = args.profile === undefined ? 'car' : str(args.profile).toLowerCase();
      if (!PROFILES.includes(profile)) return bad(`Unknown profile "${args.profile}". Use car, bike or foot.`);
      const from = await resolvePoint(ctx, 'from', args.from);
      if (from.error) return bad(from.error);
      const to = await resolvePoint(ctx, 'to', args.to);
      if (to.error) return bad(to.error);
      const url = new URL('https://maps.flisk.si/api/route');
      url.searchParams.set('profile', profile);
      url.searchParams.set('from', `${from.lon},${from.lat}`); // lon,lat for the API
      url.searchParams.set('to', `${to.lon},${to.lat}`);
      const r = await ctx.route(url, { fetch: ctx.fetch, cache: ctx.cache });
      if (!r.ok) return bad(`No ${profile} route found between ${from.name} and ${to.name}.`);
      const j = await r.json();
      const km = (j.distance / 1000).toFixed(1);
      const min = Math.max(1, Math.round(j.duration / 60));
      const link = mapUrl(ctx.origins.self, to.bare ? { lat: to.lat, lon: to.lon } : to); // a bare coordinate has no name to show
      const data = {
        from: { name: from.name, lat: from.lat, lon: from.lon },
        to: { name: to.name, lat: to.lat, lon: to.lon },
        profile,
        distance: j.distance,
        duration: j.duration,
        steps: j.steps,
        map_url: link,
        ...(args.include_geometry === true ? { geometry: j.geometry } : {}),
      };
      const text = [`${from.name} to ${to.name} by ${profile}: ${km} km, about ${min} min.`, ...j.steps.map((s, i) => `${i + 1}. ${s.text}${s.distance ? ` (${s.distance} m)` : ''}`), `Open on the map: ${link}`].join('\n');
      return out(text, data);
    },
  },
  {
    name: 'find_place',
    title: 'Find a place',
    description: 'Search for places by name or address on open data (search.flisk.si). Returns name, address, kind, coordinates and a maps.flisk.si link for each. Optionally pass lat and lon to rank results near that point.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'What to look for: a place name, address or kind of place, such as "pharmacy Ljubljana".' },
        lat: { type: 'number', description: 'Optional latitude (-90 to 90) of a point to search near. Give it together with lon.' },
        lon: { type: 'number', description: 'Optional longitude (-180 to 180) of a point to search near. Give it together with lat.' },
      },
      required: ['q'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run(args, ctx) {
      const q = str(args.q);
      if (!q) return bad('Give "q": the place name or address to look for.');
      const hasNear = args.lat !== undefined || args.lon !== undefined;
      const lat = num(args.lat);
      const lon = num(args.lon);
      if (hasNear && !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return bad('Give both "lat" (-90 to 90) and "lon" (-180 to 180) as numbers, or neither.');
      const places = await searchPlaces(ctx, q, hasNear ? { lat, lon } : null);
      if (places === null) return bad('Place search is not answering right now. Try again in a moment.');
      if (!places.length) return bad(`No place found for "${q}".`);
      const list = places.slice(0, 8).map((p) => ({ name: p.name, address: p.address || '', kind: p.kind || '', lat: p.lat, lon: p.lon, map_url: mapUrl(ctx.origins.self, p) }));
      return out(list.map((p, i) => `${i + 1}. ${p.name}${p.address ? `, ${p.address}` : ''}${p.kind ? ` (${p.kind})` : ''} at ${fmt(p.lat)},${fmt(p.lon)}: ${p.map_url}`).join('\n'), { places: list });
    },
  },
  {
    name: 'map_link',
    title: 'Link to a place on the map',
    description: 'Build a maps.flisk.si link that opens the map on a given point, with an optional label. Makes no network call.',
    inputSchema: {
      type: 'object',
      properties: {
        lat: { type: 'number', description: 'Latitude, -90 to 90.' },
        lon: { type: 'number', description: 'Longitude, -180 to 180.' },
        name: { type: 'string', description: 'Optional label shown on the place card.' },
      },
      required: ['lat', 'lon'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run(args, ctx) {
      const lat = num(args.lat);
      const lon = num(args.lon);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return bad('Give "lat" (-90 to 90) and "lon" (-180 to 180) as numbers.');
      const name = str(args.name).slice(0, 120);
      const url = mapUrl(ctx.origins.self, { lat, lon, name });
      return out(url, { url, lat, lon, ...(name ? { name } : {}) });
    },
  },
  {
    name: 'plan_day_out',
    title: 'Plan a day out',
    description: 'Suggest places for a day out near a place, for a group on a date: playgrounds, indoor play, pools, zoos and petting farms, museums, theme parks, ice rinks, bowling, climbing, national parks and sights. Uses the weather forecast (or the weather you give), puts indoor places first when rain is forecast, leaves out places too old for the youngest child, places closed that day or out of season (an outdoor pool in winter), and says why. Places come from OpenStreetMap plus hand-checked facts; the world is filled in region by region each night.',
    inputSchema: {
      type: 'object',
      properties: {
        near: { type: 'string', description: `Where to start from: a place name such as "Breda", or coordinates. ${LAT_LON}` },
        date: { type: 'string', description: 'The day, YYYY-MM-DD. Default: today.' },
        adults: { type: 'integer', minimum: 0, maximum: 20, default: 2, description: 'How many adults.' },
        kids: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 17 }, description: 'Each child\'s age, for example [3, 7].' },
        km: { type: 'integer', enum: trips.RADII, default: 25, description: 'How far to look, in km.' },
        want: { type: 'array', items: { type: 'string', enum: trips.INTERESTS.map((i) => i[0]) }, description: 'What they feel like (any of these). Leave out for everything.' },
        indoor: { type: 'boolean', default: false, description: 'true when they want to stay indoors: outdoor places are left out, and places the map does not say are indoor come after the indoor ones.' },
        weather: { type: 'string', enum: ['sun', 'cloud', 'rain'], description: 'Leave out to use the forecast (about two weeks ahead).' },
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 10, description: 'How many places to return.' },
      },
      required: ['near'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run(args, ctx) {
      const opts = dayOutOptions(args);
      if (opts.error) return bad(opts.error);
      const from = await resolvePoint(ctx, 'near', args.near);
      if (from.error) return bad(from.error);
      const d = await dayOut(from, opts, ctx.dayOut);
      return out(dayOutText(d), d);
    },
  },
];

const prompts = [
  {
    name: 'get_directions_between',
    title: 'Directions between two places',
    description: 'Get directions from one place to another.',
    arguments: [
      { name: 'from', description: 'Where to start: a place name or "lat,lon".', required: true },
      { name: 'to', description: 'Where to go: a place name or "lat,lon".', required: true },
    ],
    build: ({ from, to }) => ({
      description: 'Get directions from one place to another.',
      messages: [{ role: 'user', content: { type: 'text', text: `Use the get_directions tool to get directions from "${from.trim()}" to "${to.trim()}". Tell me the distance, the travel time and the main steps, and give me the map link.` } }],
    }),
  },
  {
    name: 'find_a_place_on_the_map',
    title: 'Find a place on the map',
    description: 'Find a place and get a map link.',
    arguments: [{ name: 'q', description: 'The place name, address or kind of place to look for.', required: true }],
    build: ({ q }) => ({
      description: 'Find a place and get a map link.',
      messages: [{ role: 'user', content: { type: 'text', text: `Use the find_place tool to look for "${q.trim()}". List the best matches with their addresses and map links.` } }],
    }),
  },
];

export const product = {
  serverName: 'flisk-maps',
  instructions: 'Read-only map tools on open data (OpenStreetMap, OSRM). All coordinates in tool inputs are "lat,lon" (latitude first). Use find_place to look a place up, get_directions for a route, map_link to build a maps.flisk.si link, plan_day_out for day out ideas for a group on a date. Nothing is stored and no sign-in is needed.',
  tools,
  prompts,
};
