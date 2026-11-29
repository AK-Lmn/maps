// Turn-by-turn maths for maps.flisk.si, with no map and no browser in it so it can be tested alone.
// A route is { distance, geometry: { coordinates: [[lon, lat], ...] }, steps: [{ text, distance, type, mod, lon, lat }] }.
(function (root) {
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;

  // Metres between two [lon, lat] points.
  function haversine(a, b) {
    const dLat = rad(b[1] - a[1]);
    const dLon = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // Cumulative length of the line at each vertex, scaled so the end equals the route's own distance, plus where each step starts.
  function prepare(route) {
    const c = route.geometry.coordinates;
    const cum = [0];
    for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + haversine(c[i - 1], c[i]));
    const k = cum[cum.length - 1] > 0 && route.distance > 0 ? route.distance / cum[cum.length - 1] : 1;
    let at = 0;
    const starts = route.steps.map((s) => {
      const v = at;
      at += s.distance || 0;
      return v;
    });
    return { c, cum, k, starts, total: route.distance };
  }

  // Where a position sits on the route: metres travelled along it, and metres off it.
  function locate(prep, pos) {
    const { c, cum, k } = prep;
    const kx = Math.cos(rad(pos[1])) * 111320;
    const ky = 110540;
    let best = { along: 0, off: Infinity };
    for (let i = 0; i + 1 < c.length; i++) {
      const ax = (c[i][0] - pos[0]) * kx;
      const ay = (c[i][1] - pos[1]) * ky;
      const bx = (c[i + 1][0] - pos[0]) * kx;
      const by = (c[i + 1][1] - pos[1]) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const off = Math.hypot(ax + t * dx, ay + t * dy);
      if (off < best.off) best = { off, along: (cum[i] + t * (cum[i + 1] - cum[i])) * k };
    }
    return best;
  }

  // The next manoeuvre ahead of `along`: its step index and the metres to it. Step 0 (depart) is behind you from the start.
  function upcoming(prep, along) {
    const { starts, total } = prep;
    for (let j = 1; j < starts.length; j++) if (starts[j] > along + 5) return { index: j, distance: Math.max(0, Math.round(starts[j] - along)) };
    return { index: starts.length - 1, distance: Math.max(0, Math.round(total - along)) };
  }

  // Degrees to turn an "up" arrow for a manoeuvre.
  const TURN = { straight: 0, 'slight right': 45, right: 90, 'sharp right': 135, uturn: 180, 'sharp left': -135, left: -90, 'slight left': -45 };
  const arrow = (step) => (step && step.mod in TURN ? TURN[step.mod] : 0);

  // Whole route left to travel, and the time left in proportion to the distance left.
  function remaining(route, along) {
    const left = Math.max(0, route.distance - along);
    return { distance: Math.round(left), duration: Math.round(route.duration * (route.distance > 0 ? left / route.distance : 0)) };
  }

  // Reports that sit on a route (within `within` metres of its line), nearest the start first, each with its place along it.
  function onRoute(route, reports, within = 40) {
    if (!reports.length || !route.geometry.coordinates.length) return [];
    const prep = prepare(route);
    return reports
      .map((r) => ({ ...r, ...locate(prep, [r.lon, r.lat]) }))
      .filter((r) => r.off <= within)
      .sort((a, b) => a.along - b.along);
  }

  // Places where the map data cannot say which roads are open or safe. [name, west, south, east, north]
  const WAR = [
    ['Ukraine', 22.0, 44.3, 40.3, 52.4],
    ['Gaza', 34.2, 31.2, 34.6, 31.6],
  ];

  // The war zone a route starts in, ends in or crosses, or null.
  function warZone(route) {
    const c = route.geometry.coordinates;
    for (const [name, w, s, e, n] of WAR) {
      const step = Math.max(1, Math.floor(c.length / 400)); // looking at a few hundred points is enough
      for (let i = 0; i < c.length; i += step) if (c[i][0] >= w && c[i][0] <= e && c[i][1] >= s && c[i][1] <= n) return name;
    }
    return null;
  }

  const api = { warZone, haversine, prepare, locate, upcoming, arrow, remaining, onRoute };
  root.FliskNav = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
