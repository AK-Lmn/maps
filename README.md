# maps.flisk.si

A free map in the browser, like Google Maps, on open data. A Cloudflare Worker plus two static files.

- Map: MapLibre GL (pinned with SRI) and OpenFreeMap vector tiles. Satellite: Esri World Imagery.
- Search: the box is `search.flisk.si/embed` in a frame; a picked place comes back by `postMessage` (origin checked both ways).
- Click a place or anywhere on the map for a place card: Directions, Share, Search (search.flisk.si) and Ask (advanced search on chat.flisk.si).
- Directions by car, bike or on foot: `/api/route`, proxied to FOSSGIS OSRM (routing.openstreetmap.de) and cached.
- Links: `?q=` searches on load, `?place=lat,lon&name=` opens a place, `#map=zoom/lat/lon` keeps the view.

```bash
bun test
bun run dev        # http://localhost:8797, expects search on :8798
bun run check      # wrangler dry-run bundle
```
