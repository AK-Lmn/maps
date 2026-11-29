// Step 2 of building the day-out place files: shape the extracted elements with the page's own rules and write them
// as half-degree tiles the page loads around a point.
//   bun scripts/places-build.js elements.json nl [out-dir]
// -> <out-dir>/<region>/index.json { region, built, bbox, cells } and <out-dir>/<region>/<lat>_<lon>.json
// out-dir is public/places by default; the nightly world run (scripts/places-world.js) writes to the places branch.
// The whole run, from a fresh Geofabrik extract (see scripts/places-extract.py):
//   curl -LO https://download.geofabrik.de/europe/netherlands-latest.osm.pbf
//   python scripts/places-extract.py netherlands-latest.osm.pbf > elements.json && bun scripts/places-build.js elements.json nl
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
const T = require('../public/trips.js');

const [file, region, out] = process.argv.slice(2);
if (!file || !/^[a-z0-9][a-z0-9-]{1,60}$/.test(region || '')) throw new Error('usage: bun scripts/places-build.js elements.json <region> [out-dir]');
const places = T.shapeAll(await Bun.file(file).json());
const dir = out ? new URL(`${region}/`, `file://${require('node:path').resolve(out)}/`) : new URL(`../public/places/${region}/`, import.meta.url);
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) rmSync(new URL(f, dir));

const cells = new Map();
const bbox = [90, 180, -90, -180];
for (const p of places) {
  const key = T.cellOf(p.lat, p.lon);
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key).push(p);
  bbox[0] = Math.min(bbox[0], p.lat);
  bbox[1] = Math.min(bbox[1], p.lon);
  bbox[2] = Math.max(bbox[2], p.lat);
  bbox[3] = Math.max(bbox[3], p.lon);
}
for (const [key, list] of cells) writeFileSync(new URL(`${key}.json`, dir), JSON.stringify(list));
const index = { region, built: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap contributors (ODbL), via download.geofabrik.de', bbox: bbox.map((n) => Math.round(n * 1e3) / 1e3), cells: [...cells.keys()].sort(), places: places.length };
writeFileSync(new URL('index.json', dir), JSON.stringify(index));
const kinds = {};
for (const p of places) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
console.log(`${places.length} places in ${cells.size} tiles`, kinds);
