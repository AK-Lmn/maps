// Day out ideas for maps.flisk.si: a small list of places with the facts OpenStreetMap does not have (who they suit,
// indoor or outdoor, when they are open), and the rules that pick the ones that fit a group, a date and the weather.
// No map and no browser in here, so it can be tested alone (test/trips.test.js).
(function (root) {
  // setting: indoor | mixed (good parts indoors) | outdoor. minAge: the youngest it is for (0 = all ages).
  // dates: a place open only part of the year, { from, to } as YYYY-MM-DD. since: the year it opened.
  // Add a place here with facts from its own website; leave a field out rather than guess it.
  // logo: false when the site's icon is not the place's own logo; the list then shows an emoji for the kind of place.
  const PLACES = [
    {
      id: 'efteling',
      name: 'Efteling',
      kind: 'Theme park',
      address: 'Europalaan 1, 5171 KW Kaatsheuvel, Netherlands',
      lat: 51.64995,
      lon: 5.04773,
      setting: 'mixed',
      minAge: 0,
      tags: ['rides', 'fairytales'],
      since: 1952,
      note: 'Fairy-tale theme park; many attractions are indoors. Some rides have a height limit.',
      web: 'https://www.efteling.com',
    },
    {
      id: 'niervaert',
      name: 'Optisport zwembad De Niervaert',
      kind: 'Swimming pool',
      address: 'Molenvliet 7, 4791 GB Klundert, Netherlands',
      lat: 51.6701,
      lon: 4.53692,
      setting: 'indoor',
      minAge: 0,
      tags: ['swimming'],
      note: 'Indoor pool. Check the open swim times for your day on the website.',
      web: 'https://www.optisport.nl',
    },
    {
      id: 'beekse-bergen',
      name: 'Safaripark Beekse Bergen',
      kind: 'Safari park',
      address: 'Beekse Bergen 1, 5081 NJ Hilvarenbeek, Netherlands',
      lat: 51.51848,
      lon: 5.10871,
      setting: 'outdoor',
      minAge: 0,
      tags: ['animals'],
      since: 1968,
      note: 'Safari park, mostly outdoors: on foot, by car or by boat.',
      web: 'https://www.beeksebergen.nl',
    },
    {
      id: 'miniworld',
      name: 'Miniworld Rotterdam',
      kind: 'Model world',
      address: 'Weena 745, 3013 AL Rotterdam, Netherlands',
      lat: 51.92283,
      lon: 4.46513,
      setting: 'indoor',
      minAge: 0,
      tags: ['museum'],
      note: 'A huge model railway world, all indoors.',
      web: 'https://www.miniworldrotterdam.com',
    },
    {
      id: 'bergs-winterparadijs',
      name: 'Bergs Winterparadijs',
      kind: 'Ice rink',
      address: 'Grote Markt, 4611 NR Bergen op Zoom, Netherlands',
      lat: 51.49451,
      lon: 4.28705,
      setting: 'mixed',
      minAge: 0,
      tags: ['skating', 'christmas'],
      dates: { from: '2026-11-27', to: '2027-01-03', label: 'Christmas season' },
      note: 'Seasonal ice rink on the Grote Markt, with an indoor and an outdoor rink and a heated winter pavilion.',
      web: 'https://www.stichtingwinterevents.nl/evenementen/bergs-winterparadijs/',
      logo: false, // the site's icon is WordPress's own, not the event's
    },
    {
      id: 'kleine-biesbosch',
      name: 'Recreatieboerderij De Kleine Biesbosch',
      aka: ['Recreatieparadijs De Belhamel', 'De Belhamel', 'De Kleine Biesbosch'], // OpenStreetMap has it as De Belhamel
      kind: 'Recreation farm',
      address: 'Brugdam 17, 4926 CS Lage Zwaluwe, Netherlands',
      lat: 51.71017,
      lon: 4.71291,
      setting: 'mixed',
      minAge: 0,
      tags: ['playground', 'bowling'],
      note: 'Indoor playground with a four-storey climbing frame and trampolines; outside an air trampoline, a zip line, sandpits and a pond to boat across to an island. Bowling and a restaurant too.',
      web: 'https://dekleinebiesbosch.nl',
    },
  ];

  const INTERESTS = [
    ['rides', 'Rides'],
    ['swimming', 'Swimming'],
    ['animals', 'Animals'],
    ['museum', 'Museums'],
    ['skating', 'Skating'],
    ['christmas', 'Christmas'],
    ['fairytales', 'Fairy tales'],
    ['playground', 'Playgrounds'],
    ['bowling', 'Bowling'],
  ];

  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  function km(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (iso) => `${+iso.slice(8, 10)} ${MONTH[+iso.slice(5, 7) - 1]}`;

  // true: open on that date; false: not; null: open all year.
  function inSeason(p, date) {
    if (!p.dates) return null;
    return date >= p.dates.from && date <= p.dates.to;
  }

  // weather: sun | cloud | rain | unknown. Rain (or snow) hides outdoor-only places and puts indoor ones first.
  // opts: { from: {lat, lon}, date: 'YYYY-MM-DD', kids: [ages], adults, weather, want: [tags] }
  function recommend(opts, places = PLACES) {
    const kids = (opts.kids || []).filter((a) => Number.isFinite(a) && a >= 0);
    const youngest = kids.length ? Math.min(...kids) : null;
    const wet = opts.weather === 'rain';
    const want = opts.want || [];
    const fits = [];
    const hidden = [];
    for (const p of places) {
      const season = inSeason(p, opts.date);
      let why = '';
      if (season === false) why = opts.date < p.dates.from ? `Opens ${day(p.dates.from)}` : `Closed for the season since ${day(p.dates.to)}`;
      else if (youngest != null && youngest < (p.minAge || 0)) why = `For ages ${p.minAge}+, the youngest is ${youngest}`;
      else if (wet && p.setting === 'outdoor') why = 'Outdoors, and rain is forecast';
      else if (want.length && !p.tags.some((t) => want.includes(t))) why = 'Not what you picked';
      const out = { ...p, km: opts.from ? Math.round(km(opts.from, p)) : null, seasonal: season === true };
      if (why) hidden.push({ ...out, why });
      else fits.push(out);
    }
    const rank = (p) => (p.seasonal ? 0 : 2) + (wet && p.setting !== 'indoor' ? 1 : 0);
    fits.sort((a, b) => rank(a) - rank(b) || (a.km ?? 0) - (b.km ?? 0));
    return { fits, hidden, youngest, people: (opts.adults || 0) + kids.length };
  }

  // The short facts shown on a suggestion: seasonal, setting, age, opened.
  function badges(p, weather) {
    const b = [];
    if (p.seasonal) b.push({ text: `${p.dates.label || 'Seasonal'} · until ${day(p.dates.to)}`, tone: 'season' });
    b.push({ text: { indoor: 'Indoor', mixed: 'Partly indoor', outdoor: 'Outdoor' }[p.setting], tone: p.setting === 'outdoor' && weather !== 'sun' ? 'warn' : 'ok' });
    b.push({ text: p.minAge ? `Ages ${p.minAge}+` : 'All ages', tone: '' });
    if (p.since) b.push({ text: `Since ${p.since}`, tone: '' });
    return b;
  }

  // The list entry for a place on the map: the same name (or a name it is also known by) within 1 km, or anything
  // of ours within 60 m. Lets a place card found by search or a map click show the facts above.
  function known(p, places = PLACES) {
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
    const n = String(p.name || '').toLowerCase();
    let best = null;
    for (const x of places) {
      const d = km(p, x);
      const names = [x.name, ...(x.aka || [])].map((s) => s.toLowerCase());
      if ((d < 1 && names.includes(n)) || d < 0.06) if (!best || d < best.d) best = { x, d };
    }
    return best ? best.x : null;
  }

  const api = { PLACES, known, INTERESTS, km, inSeason, recommend, badges, day };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FliskTrips = api;
})(typeof self !== 'undefined' ? self : this);
