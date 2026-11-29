# North star: how fast a family gets day out ideas

Serves the org North Star: [docs/NORTH_STAR.md](https://github.com/flisk-sh/.github/blob/main/docs/NORTH_STAR.md).

**Promise:** say who is going, the day and the weather, and get the places that fit, nearest first. The places come from
prebuilt OpenStreetMap tiles so nobody waits for a live map query. The metric is the seconds from asking to the answer.

**Measure:** `node bench/north-star.mjs` (Node 18+, no dependencies, read-only, no login, no secrets).

- This site: `GET https://maps.flisk.si/api/dayout?near=Breda&date=<day>&kids=3,7`, five runs, each for a different day
  (7, 8, 9 ... days ahead) so no run is answered from a cache the one before it filled. The median is `value`.
- Baseline: what a page without the prebuilt tiles has to do: one request to the public Overpass API
  (`overpass-api.de`) for the same kinds of place (playground, pool, ice rink, zoo, museum, theme park) within 25 km of
  Breda. One request, and a second try only if the first answers an error: it is a shared public service and a benchmark
  must not hammer it.

The output is `bench/north-star.json`: `value`, `baseline` (seconds), the number of places each side returned, the date
and every run.

**Target:** 10x faster (`baseline / value >= 10`). **Last run:** 0.113 s vs 39.69 s = 351x.

**Limits:**
- The baseline is one request to a service whose speed varies a lot (the first try can be a 502). Treat the ratio as
  "orders of magnitude", not as a precise 351.
- Places are not identical: the site's answer is filtered by the children's ages, opening days and the forecast (209 places
  came back); the Overpass answer is capped at 200 raw elements. The comparison is time to a usable list, not equal output.
- One place (Breda, in the Netherlands, where the prebuilt tiles are complete) and one machine. Other regions rely on the
  `places` branch tiles and may be slower.
- The target is far below the measured ratio, so this metric guards against a regression (a day out that waits on a live
  query again) more than it drives improvement.

# The brief

`node bench/brief.mjs` writes `docs/brief.json`. Sources: the live `https://maps.flisk.si/mcp`, `/api/visits` (the
Worker's own page-view counter per country, no IPs) and `/api/dayout`, a count of `test(` in `test/`, and
`bench/north-star.json`. Maps has no Flisk Analytics site, so the visitor figure is the Worker's own count.
