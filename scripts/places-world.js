// The nightly world run (.github/workflows/places.yml): builds day-out place tiles for the next few regions of the
// world, until the time is up, into a checkout of the `places` branch.
//   bun scripts/places-world.js <data-dir> [--minutes 150] [--only noord-brabant,utah]
// Regions are Geofabrik's smallest extracts (about 500: countries, or states and provinces of the big ones). Regions
// never built go first, then the ones built longest ago, after REFRESH_DAYS. Each region is downloaded, shaped with
// scripts/places-extract.py and scripts/places-build.js, and deleted again, so the disk never holds more than one.
// <data-dir>/index.json lists what is built: { built, source, regions: { <id>: { name, bbox, places, built } } }.
// It is written after every region, so a run that is stopped keeps what it finished.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const INDEX = 'https://download.geofabrik.de/index-v1-nogeom.json';
const REFRESH_DAYS = 90;
const MAX_BYTES = 6e9; // a bigger extract would not fit the runner's disk with its elements file
const FIRST = ['europe', 'north-america', 'australia-oceania', 'asia', 'south-america', 'central-america', 'africa', 'russia', 'antarctica'];

// The regions to build: every extract that is not split further and is not one of Geofabrik's overlapping
// "special" regions (us-west, alps, ...). `top` is the continent, for the order.
export function leaves(features) {
  const props = features.map((f) => f.properties);
  const parents = new Set(props.map((p) => p.parent).filter(Boolean));
  const special = new Set(props.flatMap((p) => p.special_regions || []));
  const byId = new Map(props.map((p) => [p.id, p]));
  const top = (p) => {
    let at = p;
    while (at.parent && byId.has(at.parent)) at = byId.get(at.parent);
    return at.id;
  };
  // Ids are folder names on the places branch: us/arizona becomes us-arizona.
  return props
    .filter((p) => p.urls?.pbf && !parents.has(p.id) && !special.has(p.id))
    .map((p) => ({ id: p.id.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: p.name, pbf: p.urls.pbf, top: top(p) }))
    .filter((r) => /^[a-z0-9][a-z0-9-]{1,60}$/.test(r.id));
}

// What to build next: never built first (Europe, then North America, ...), then the oldest, once older than the refresh.
export function order(regions, built, today = new Date().toISOString().slice(0, 10)) {
  const rank = (r) => (FIRST.includes(r.top) ? FIRST.indexOf(r.top) : FIRST.length);
  const age = (d) => (Date.parse(today) - Date.parse(d)) / 864e5;
  const fresh = regions.filter((r) => !built[r.id]).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const old = regions.filter((r) => built[r.id] && age(built[r.id].built) >= REFRESH_DAYS).sort((a, b) => built[a.id].built.localeCompare(built[b.id].built));
  return [...fresh, ...old];
}

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
  return r;
};

async function main() {
  const argv = process.argv.slice(2);
  const data = resolve(argv[0] || '');
  if (!argv[0] || !existsSync(data)) throw new Error('usage: bun scripts/places-world.js <data-dir> [--minutes 150] [--only a,b]');
  const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);
  const deadline = Date.now() + Number(opt('--minutes') || 150) * 60e3;
  const only = opt('--only')?.split(',').map((x) => x.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const at = join(data, 'index.json');
  const world = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : { regions: {} };
  world.source = 'OpenStreetMap contributors (ODbL), via download.geofabrik.de';

  const all = leaves((await (await fetch(INDEX)).json()).features);
  const todo = only ? all.filter((r) => only.includes(r.id)) : order(all, world.regions);
  console.log(`${all.length} regions, ${Object.keys(world.regions).length} built, ${todo.length} to do`);
  const tmp = mkdtempSync(join(tmpdir(), 'places-'));
  const done = [];
  for (const r of todo) {
    if (Date.now() > deadline - 10 * 60e3) break; // keep time to commit
    const head = await fetch(r.pbf, { method: 'HEAD' });
    const size = Number(head.headers.get('content-length') || 0);
    if (size > MAX_BYTES) {
      console.log(`skip ${r.id}: ${(size / 1e9).toFixed(1)} GB`);
      continue;
    }
    const pbf = join(tmp, 'region.osm.pbf');
    const els = join(tmp, 'elements.json');
    try {
      console.log(`${r.id} (${r.name}, ${(size / 1e6).toFixed(0)} MB)`);
      run('curl', ['-sSfL', '--retry', '3', '-A', 'flisk-maps places builder (+https://maps.flisk.si)', '-o', pbf, r.pbf]);
      const fd = openSync(els, 'w');
      try {
        run('python', ['-I', resolve(import.meta.dir, 'places-extract.py'), pbf], { stdio: ['ignore', fd, 'inherit'] });
      } finally {
        closeSync(fd);
      }
      rmSync(pbf, { force: true });
      run('bun', [resolve(import.meta.dir, 'places-build.js'), els, r.id, data]);
      const idx = JSON.parse(readFileSync(join(data, r.id, 'index.json'), 'utf8'));
      world.regions[r.id] = { name: r.name, bbox: idx.bbox, places: idx.places, built: idx.built };
      world.built = idx.built;
      writeFileSync(at, JSON.stringify(world));
      done.push(r.id);
    } catch (e) {
      console.log(`failed ${r.id}: ${e.message}`);
    } finally {
      rmSync(pbf, { force: true });
      rmSync(els, { force: true });
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  const total = Object.values(world.regions).reduce((n, r) => n + r.places, 0);
  console.log(`built ${done.length}: ${done.join(', ')}. ${Object.keys(world.regions).length}/${all.length} regions, ${total} places`);
  writeFileSync(join(data, 'LAST_RUN'), `${done.length} regions: ${done.join(' ')}\n${Object.keys(world.regions).length} of ${all.length} regions built, ${total} places\n`);
}

if (import.meta.main) await main();
