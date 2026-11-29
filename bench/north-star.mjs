#!/usr/bin/env node
// North star: seconds from asking for a family day out near Breda to the list of places that fit.
//   node bench/north-star.mjs [--runs 5]
// This site:  GET https://maps.flisk.si/api/dayout?near=Breda&date=<7 days ahead, then 8, 9 ...>&kids=3,7   (median of N runs, 25 km, places from
//             prebuilt OpenStreetMap tiles plus the forecast), the answer the "Day out" page shows.
// Baseline:   what a page without the prebuilt tiles has to do: ask the public Overpass API for the same kinds of place
//             (playground, pool, ice rink, zoo, museum, theme park) within 25 km of Breda. One request (a second try only if
//             the first one answers an error), because it is a shared public service and a benchmark must not hammer it.
// Read-only, no login, no secrets. Prints the JSON that goes in bench/north-star.json.
const runs = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 5;
const H = { "user-agent": "flisk-maps-bench" };
// each run asks for a different day (7, 8, 9 ... days ahead) so no run is answered from a cache the one before it filled
const dateAt = (i) => new Date(Date.now() + (7 + i) * 86400000).toISOString().slice(0, 10);
const timed = async (url, init) => {
  const t = performance.now();
  const r = await fetch(url, init);
  const body = await r.text();
  return { s: (performance.now() - t) / 1000, status: r.status, body };
};
const mine = [];
let places = 0;
for (let i = 0; i < runs; i++) {
  const r = await timed(`https://maps.flisk.si/api/dayout?near=Breda&date=${dateAt(i)}&kids=3,7`, { headers: H });
  if (r.status !== 200) throw new Error(`maps.flisk.si answered ${r.status}`);
  places = JSON.parse(r.body).count;
  mine.push(r.s);
}
const q = '[out:json][timeout:25];(nwr["leisure"~"playground|swimming_pool|ice_rink"](around:25000,51.58878,4.77602);nwr["tourism"~"zoo|museum|theme_park"](around:25000,51.58878,4.77602););out center tags 200;';
let base = null, tries = 0;
for (; tries < 2 && !base; tries++) {
  const r = await timed("https://overpass-api.de/api/interpreter", { method: "POST", headers: { ...H, "content-type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
  if (r.status === 200) base = r;
}
if (!base) throw new Error("Overpass did not answer in two tries; nothing is written, run again later");
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const r3 = (x) => Math.round(x * 1000) / 1000;
console.log(JSON.stringify({
  value: r3(median(mine)), baseline: r3(base.s), unit: "s", runs, places, overpassElements: JSON.parse(base.body).elements.length, overpassTries: tries,
  measuredAt: new Date().toISOString(), run: process.env.GITHUB_SERVER_URL ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "local",
  mineRuns: mine.map(r3),
}, null, 2));
