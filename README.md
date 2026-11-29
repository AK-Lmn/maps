# maps.flisk.si

A free map in the browser, like Google Maps, on open data. A Cloudflare Worker plus two static files.

- Map: MapLibre GL (pinned with SRI) and OpenFreeMap vector tiles. Satellite: Esri World Imagery.
- Search: the box is `search.flisk.si/embed` in a frame; a picked place comes back by `postMessage` (origin checked both ways).
- Click a place or anywhere on the map for a place card: Directions, Share, Search (search.flisk.si) and Ask (advanced search on chat.flisk.si).
- Directions by car, bike or on foot: `/api/route`, proxied to FOSSGIS OSRM (routing.openstreetmap.de) and cached.
- Claude: `POST /mcp` is a read-only MCP server, see "Use it from Claude" below.
- Day out ideas: say who is going (adults, each child's age), the day, the weather (the forecast from Open-Meteo via `/api/weather`, or pick it) and what you feel like, and get the places that fit, nearest first, with what was left out and why. Seasonal places (a Christmas ice rink) come first while they are open. Places are real ones from OpenStreetMap near you (5 to 100 km): playgrounds, indoor play, indoor and outdoor pools, climbing, zoos and petting farms, museums, theme parks, ice rinks, bowling, national parks and well-known sights (ones with a Wikidata item). They come from prebuilt tiles: the Netherlands in `public/places/nl/`, the rest of the world on the `places` branch, served at `/places/w/`. A nightly GitHub Actions job (`.github/workflows/places.yml`, `scripts/places-world.js`) builds two of Geofabrik's ~520 regions each night: first the ones where the map's visitors are (the Worker counts page views per country and state or province, no IPs, in the `Visits` Durable Object; `/api/visits` lists the counts), then the rest of the world, then refreshes each region every 90 days. Where no region is built yet the page asks Overpass. A few places have hand-checked facts (ages, season) in `public/trips.js`; a place card shows them too.
- Links: `?q=` searches on load, `?place=lat,lon&name=` opens a place, `#map=zoom/lat/lon` keeps the view.

## Use it from Claude

A read-only MCP server (no sign-in, nothing stored) at `https://maps.flisk.si/mcp`:

- `get_directions`: distance, duration and turn-by-turn steps between two places by car, bike or on foot. `from` and `to` are place names or `lat,lon` coordinates (latitude first).
- `find_place`: search places by name or address, each with a maps.flisk.si link.
- `map_link`: a maps.flisk.si link that opens a given `lat`, `lon`.
- `plan_day_out`: day out ideas near a place for a group on a date: the places that fit (forecast, children's ages, opening days, season) and what was left out and why. The same answer as JSON: `GET /api/dayout?near=Breda&date=2026-12-05&kids=3,7&want=swimming`.

```bash
claude mcp add --transport http flisk-maps https://maps.flisk.si/mcp
```

```bash
bun test
bun run dev        # http://localhost:8797, expects search on :8798
bun run check      # wrangler dry-run bundle
```
