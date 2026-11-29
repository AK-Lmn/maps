// Day out ideas for maps.flisk.si: a small list of places with the facts OpenStreetMap does not have (who they suit,
// indoor or outdoor, when they are open), and the rules that pick the ones that fit a group, a date and the weather.
// No map and no browser in here, so it can be tested alone (test/trips.test.js).
(function (root) {
  // setting: indoor | mixed (good parts indoors) | outdoor. minAge: the youngest it is for (0 = all ages).
  // dates: a place open only part of the year, { from, to } as YYYY-MM-DD. since: the year it opened.
  // Add a place here with facts from its own website; leave a field out rather than guess it.
  // schedule: the opening hours, from the place's own website (map places have OpenStreetMap's text in hours). A list of periods { from?, to?, week }, where week is
  //   Monday..Sunday and each day is 'HH:MM-HH:MM' (', ' between two slots) or null for closed. Outside every period
  //   the hours are unknown. special: { 'YYYY-MM-DD': 'HH:MM-HH:MM' | null } for holidays. closed: [{ from, to, why }].
  //   Leave schedule out when the website has no clear table; the card then says to check the website.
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
      schedule: [
        { to: '2026-12-17', week: [null, null, '12:00-17:00', '12:00-17:00', '12:00-17:00', '10:00-17:00', '13:00-17:00'] },
        { from: '2026-12-18', to: '2027-01-03', week: ['10:00-17:00', '10:00-17:00', '10:00-17:00', '10:00-17:00', '10:00-17:00', '10:00-17:00', '13:00-17:00'] },
      ],
      special: { '2026-12-25': null, '2027-01-01': null },
      closed: [{ from: '2027-01-04', to: '2027-03-29', why: 'Closed while it moves' }],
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
      schedule: [{ from: '2026-11-27', to: '2027-01-03', week: Array(7).fill('11:00-24:00') }],
      special: { '2026-12-23': '12:00-24:00', '2026-12-24': '11:00-18:00', '2026-12-30': '12:00-24:00', '2026-12-31': '11:00-18:00' },
    },
    {
      id: 'bosselaar',
      name: 'Buitenbad De Bosselaar',
      aka: ['De Bosselaar', 'Zwembad De Bosselaar'], // OpenStreetMap has it as a swimming sports centre, without "outdoor"
      kind: 'Swimming pool',
      address: 'Vaandelweg 1, 4761 BC Zevenbergen, Netherlands',
      lat: 51.63928,
      lon: 4.60679,
      setting: 'outdoor',
      minAge: 0,
      tags: ['swimming'],
      note: 'Open-air pool (Optisport) with a 25 m pool; open from 1 May to the end of August, longer on warm days.',
      web: 'https://www.optisport.nl/buitenbad-de-bosselaar-zevenbergen',
      summer: ['05-01', '08-31'],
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
      schedule: [{ week: [null, null, '12:00-18:00', null, '12:00-18:00', '10:00-18:00', '10:00-18:00'] }], // Mon, Tue, Thu: groups on request
      special: { '2026-12-25': null, '2026-12-26': '10:00-17:00', '2027-01-01': null },
    },
    {
      id: 'funzone-breda',
      name: 'FunZone Breda',
      aka: ['FunZone'],
      kind: 'Indoor playground',
      address: 'Terheijdenseweg 500, 4826 AB Breda, Netherlands',
      lat: 51.61496,
      lon: 4.77473,
      setting: 'indoor',
      minAge: 0,
      tags: ['playground', 'active'],
      note: 'Big indoor playground and glow-in-the-dark minigolf. The trampoline park is for ages 6+ (ages 0 to 5: weekends 10:00 to 11:00 only).',
      web: 'https://www.funzone.nl/locaties/breda/',
      schedule: [{ week: Array(7).fill('09:00-18:00') }],
    },
    {
      id: 'monkey-town-breda',
      name: 'Monkey Town Breda',
      aka: ['Monkey Town'],
      kind: 'Indoor playground',
      address: 'Tramsingel 48, 4814 AC Breda, Netherlands',
      lat: 51.59097,
      lon: 4.76474,
      setting: 'indoor',
      minAge: 0,
      tags: ['playground', 'active'],
      note: 'Indoor playground for ages 0 to 12, with a toddler zone, a fun house and a trampoline zone.',
      web: 'https://monkeytown.eu/nl/breda/home',
      schedule: [{ week: Array(7).fill('09:00-18:00') }],
      special: { '2026-12-24': '09:00-17:00', '2026-12-25': null, '2026-12-26': '10:00-17:00', '2026-12-31': '09:00-17:00', '2027-01-01': '10:00-17:00' },
    },
    {
      id: 'funzone-roosendaal-trampoline',
      name: 'FunZone Roosendaal trampoline park',
      aka: ['FunZone', 'FunZone Roosendaal', 'Krazy Kangaroo'],
      kind: 'Trampoline park',
      address: 'De Stok 10B, 4703 SZ Roosendaal, Netherlands',
      lat: 51.53664,
      lon: 4.4349,
      setting: 'indoor',
      minAge: 6,
      tags: ['active'],
      note: 'Indoor trampoline park for ages 6+. The same building has an indoor playground and glow-in-the-dark lasergame.',
      web: 'https://www.funzone.nl/locaties/roosendaal/trampoline-springen/',
      schedule: [{ week: ['15:00-20:00', '15:00-18:00, 19:00-20:00', '14:00-20:00', '15:00-18:00, 19:00-20:00', '15:00-20:00', '11:00-20:00', '11:00-20:00'] }],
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
    ['active', 'Climbing & trampolines'],
    ['sights', 'Sights & nature'],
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

  // Outdoor pools and water parks open only in summer: the place's own season when we know it, else May to mid
  // September north of the tropics and November to March south of them; in the tropics all year.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function outOfSummer(p, date) {
    const summer = p.summer || (p.setting === 'outdoor' && ['Swimming pool', 'Water park'].includes(p.kind) ? (p.lat >= 23 ? ['05-01', '09-15'] : p.lat <= -23 ? ['11-01', '03-31'] : null) : null);
    if (!summer || !date) return '';
    const md = date.slice(5);
    const open = summer[0] <= summer[1] ? md >= summer[0] && md <= summer[1] : md >= summer[0] || md <= summer[1];
    const m = (x) => MONTHS[Number(x.slice(0, 2)) - 1];
    return open ? '' : `Outdoor ${p.kind === 'Water park' ? 'water park' : 'pool'}, open ${m(summer[0])} to ${m(summer[1])}`;
  }

  const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
  const dash = (h) => h.replace(/-/g, '–');
  // The hours on a date: { open: 'HH:MM–HH:MM' } or { closed: 'why' }, or null when the website gives none for it.
  function hoursOn(p, date) {
    const shut = (p.closed || []).find((c) => date >= c.from && date <= c.to);
    if (shut) return { closed: `${shut.why}, ${day(shut.from)} to ${day(shut.to)}` };
    if (p.special && date in p.special) return p.special[date] ? { open: dash(p.special[date]), holiday: true } : { closed: `Closed on ${day(date)}` };
    const per = (Array.isArray(p.schedule) ? p.schedule : []).find((h) => (!h.from || date >= h.from) && (!h.to || date <= h.to));
    if (!per) return null;
    const wd = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    return per.week[wd] ? { open: dash(per.week[wd]) } : { closed: `Closed on ${DAYS[wd]}` };
  }

  // weather: sun | cloud | rain | unknown. Rain (or snow) hides outdoor-only places and puts indoor ones first.
  // opts: { from: {lat, lon}, date: 'YYYY-MM-DD', kids: [ages], adults, weather, want: [tags] }
  function recommend(opts, places = PLACES) {
    const kids = (opts.kids || []).filter((a) => Number.isFinite(a) && a >= 0);
    const youngest = kids.length ? Math.min(...kids) : null;
    const wet = opts.weather === 'rain';
    const indoorOnly = opts.indoor === true; // "indoor please": outdoor places are left out, and not-known ones come after the indoor ones
    const want = opts.want || [];
    const fits = [];
    const hidden = [];
    for (const p of places) {
      if (opts.km && opts.from && km(opts.from, p) > opts.km) continue; // outside the radius: not a suggestion, not "left out" either
      const season = inSeason(p, opts.date);
      let why = '';
      if (season === false) why = opts.date < p.dates.from ? `Opens ${day(p.dates.from)}` : `Closed for the season since ${day(p.dates.to)}`;
      else if (outOfSummer(p, opts.date)) why = outOfSummer(p, opts.date);
      else if (hoursOn(p, opts.date)?.closed) why = hoursOn(p, opts.date).closed;
      else if (youngest != null && youngest < (p.minAge || 0)) why = `For ages ${p.minAge}+, the youngest is ${youngest}`;
      else if (indoorOnly && p.setting === 'outdoor') why = 'Outdoors, and you asked for indoor';
      else if (wet && p.setting === 'outdoor') why = 'Outdoors, and rain is forecast';
      else if (want.length && !p.tags.some((t) => want.includes(t))) why = 'Not what you picked';
      // open: the hours that day; undefined for a place only the map has (no hours known, so no badge).
      const out = { ...p, open: p.osm && !p.checked ? undefined : hoursOn(p, opts.date), km: opts.from ? Math.round(km(opts.from, p)) : null, seasonal: season === true };
      if (why) hidden.push({ ...out, why });
      else fits.push(out);
    }
    // Seasonal first, then (in rain) indoor before partly indoor before not-known; then the hand-checked places, then distance.
    const rank = (p) => (p.seasonal ? 0 : 10) + (wet || indoorOnly ? { indoor: 0, mixed: 1, unknown: 2 }[p.setting] ?? 3 : 0);
    fits.sort((a, b) => rank(a) - rank(b) || (a.km ?? 0) - (b.km ?? 0));
    return { fits, hidden, youngest, people: (opts.adults || 0) + kids.length };
  }

  // The short facts shown on a suggestion: hours that day, seasonal, setting, age, opened.
  function badges(p, weather) {
    const b = [];
    // p.open is set by recommend() for the chosen day; a place card has no day, so it gets no hours badge.
    if (p.open?.open) b.push({ text: `Open ${p.open.open}${p.open.holiday ? ' (holiday hours)' : ''}`, tone: 'ok' });
    else if (p.open === null) b.push({ text: 'Hours: check their website', tone: 'warn' });
    if (p.seasonal) b.push({ text: `${p.dates.label || 'Seasonal'} · until ${day(p.dates.to)}`, tone: 'season' });
    if (p.setting === 'unknown') b.push({ text: 'Indoor? Not on the map', tone: weather === 'rain' ? 'warn' : '' });
    else b.push({ text: { indoor: 'Indoor', mixed: 'Partly indoor', outdoor: 'Outdoor' }[p.setting], tone: p.setting === 'outdoor' && weather !== 'sun' ? 'warn' : 'ok' });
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

  // Places from the map (/api/nearby) plus the hand-checked list: a map place that is one of ours takes our facts
  // (and our name: De Belhamel on the map is De Kleine Biesbosch), the rest come as the map has them.
  function merge(mapPlaces, places = PLACES) {
    const ours = new Set();
    const out = [];
    for (const m of mapPlaces || []) {
      const k = known(m, places);
      if (k) {
        if (!ours.has(k.id)) out.push({ ...k, checked: true, osm: m.osm });
        ours.add(k.id);
      } else out.push(m);
    }
    for (const p of places) if (!ours.has(p.id)) out.push({ ...p, checked: true });
    return out;
  }

  // ---- real places from the map ----
  // Playgrounds, indoor play, pools, zoos and petting farms, museums, theme parks, ice rinks, bowling, trampoline parks
  // and climbing around a point, from OpenStreetMap through Overpass. The page asks Overpass itself (its public server is
  // for browser tools people use, not for servers), once per area and radius, and keeps the answer for the session.
  // Each place gets what the rules need from its tags: an interest, indoor/outdoor (or "unknown" when the map does not
  // say), and min_age when tagged.
  // The main public server first, then two public mirrors: the main one says "at capacity" at busy hours.
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  const RADII = [5, 10, 25, 50, 100];
  const PLAYGROUND_KM = 15; // named playgrounds are many: further than this they are noise
  const MAX = 600;

  function overpassQuery(lat, lon, km) {
    const r = km * 1000;
    const pr = Math.min(km, PLAYGROUND_KM) * 1000;
    const at = (rad) => `(around:${rad},${lat},${lon})`;
    return `[out:json][timeout:25];(
  nwr${at(r)}[leisure~"^(indoor_play|water_park|ice_rink|bowling_alley|trampoline_park|swimming_pool|sports_centre)$"][name];
  nwr${at(pr)}[leisure=playground][name];
  nwr${at(r)}[tourism~"^(zoo|theme_park|museum|aquarium)$"][name];
  nwr${at(r)}[tourism=attraction][name][wikidata];
  nwr${at(r)}[boundary=national_park][name];
  );out center tags ${MAX};`;
  }

  const yes = (v) => v === 'yes' || v === 'true';
  const has = (s, re) => re.test(String(s || ''));

  // indoor | outdoor | unknown, from the tags the map has.
  function settingOf(t, fallback) {
    if (yes(t.indoor) || yes(t.covered) || t.location === 'indoor') return 'indoor';
    if (t.indoor === 'no' || t.covered === 'no' || t.location === 'outdoor') return 'outdoor';
    if (has(t.name, /\b(buitenbad|openluchtbad|natuurbad|buitenzwembad|openlucht)\b|klimbos|klimpark|avonturenpark/i)) return 'outdoor';
    if (has(t.name, /\b(binnen|indoor|overdekt|subtropisch)/i)) return 'indoor';
    return fallback;
  }

  // One OSM element -> a day-out place, or null when it is not one (a tennis club, a private pool).
  function shapeElement(el) {
    const t = el?.tags || {};
    const lat = el?.lat ?? el?.center?.lat;
    const lon = el?.lon ?? el?.center?.lon;
    if (!t.name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (['private', 'no', 'members'].includes(t.access) || t.swimming_pool === 'private') return null;
    const sport = String(t.sport || '');
    let kind;
    let tag;
    let setting;
    switch (t.leisure || '') {
      case 'indoor_play':
        [kind, tag, setting] = ['Indoor playground', 'playground', 'indoor'];
        break;
      case 'playground':
        [kind, tag, setting] = has(t.name, /binnenspeel|indoor/i) ? ['Indoor playground', 'playground', 'indoor'] : ['Playground', 'playground', settingOf(t, 'outdoor')];
        break;
      case 'swimming_pool':
        [kind, tag, setting] = ['Swimming pool', 'swimming', settingOf(t, 'unknown')];
        break;
      case 'water_park':
        [kind, tag, setting] = ['Water park', 'swimming', settingOf(t, 'unknown')];
        break;
      case 'ice_rink':
        [kind, tag, setting] = ['Ice rink', 'skating', settingOf(t, yes(t.building) ? 'indoor' : 'unknown')];
        break;
      case 'bowling_alley':
        [kind, tag, setting] = ['Bowling', 'bowling', 'indoor'];
        break;
      case 'trampoline_park':
        [kind, tag, setting] = ['Trampoline park', 'active', 'indoor'];
        break;
      case 'sports_centre':
        // Most sports centres are clubs (tennis, football, gyms). Only the ones a family visits for the day stay.
        if (has(sport, /swimming/) || has(t.name, /zwembad|\bbad\b|swim/i)) [kind, tag, setting] = ['Swimming pool', 'swimming', settingOf(t, 'indoor')];
        else if (has(sport, /climbing|bouldering/) || has(t.name, /klimhal|klimcentrum|boulder/i)) [kind, tag, setting] = ['Climbing', 'active', settingOf(t, 'indoor')];
        else if (has(sport, /\b(9pin|10pin|bowling)\b/) || has(t.name, /bowling/i)) [kind, tag, setting] = ['Bowling', 'bowling', 'indoor'];
        else if (has(sport, /ice_skating|skating/)) [kind, tag, setting] = ['Ice rink', 'skating', settingOf(t, 'unknown')];
        else return null;
        break;
      default:
        switch (t.tourism || '') {
          case 'zoo':
            [kind, tag, setting] = [t.zoo === 'petting_zoo' || has(t.name, /kinderboerderij/i) ? 'Petting farm' : 'Zoo', 'animals', settingOf(t, 'outdoor')];
            break;
          case 'aquarium':
            [kind, tag, setting] = ['Aquarium', 'animals', 'indoor'];
            break;
          case 'museum':
            [kind, tag, setting] = ['Museum', 'museum', 'indoor'];
            break;
          case 'theme_park':
            [kind, tag, setting] = ['Theme park', 'rides', settingOf(t, 'outdoor')];
            break;
          case 'attraction':
            // Only the ones with a Wikidata item: the rest are mostly a statue or a bench someone liked.
            if (!t.wikidata) return null;
            [kind, tag, setting] = ['Sight', 'sights', settingOf(t, yes(t.building) ? 'indoor' : 'unknown')];
            break;
          default:
            if (t.boundary === 'national_park' || ((t.boundary === 'protected_area' || t.leisure === 'nature_reserve') && t.protect_class === '2')) [kind, tag, setting] = ['National park', 'sights', 'outdoor'];
            else return null;
        }
    }
    const min = Number.parseInt(t.min_age, 10);
    const web = /^https?:\/\//i.test(t.website || t['contact:website'] || '') ? String(t.website || t['contact:website']).slice(0, 300) : '';
    const osm = `${{ node: 'N', way: 'W', relation: 'R' }[el.type] || ''}${el.id}`;
    return {
      id: `osm-${osm}`,
      name: String(t.name).slice(0, 120),
      kind,
      tags: [tag],
      setting,
      minAge: Number.isFinite(min) && min >= 0 && min < 99 ? min : 0,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      osm,
      ...(web ? { web } : {}),
      ...(t.opening_hours ? { hours: String(t.opening_hours).slice(0, 200) } : {}),
      ...(t['addr:city'] ? { town: String(t['addr:city']).slice(0, 80) } : {}),
    };
  }

  const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const close = (a, b) => Math.abs(a.lat - b.lat) < 0.003 && Math.abs(a.lon - b.lon) < 0.0045; // ~300 m

  // The map often has a pool twice (the building as a sports centre and the basin as a pool): one place per name and spot.
  function shapeAll(j) {
    const out = [];
    for (const el of j?.elements || []) {
      const p = shapeElement(el);
      if (!p) continue;
      const dup = out.find((o) => o.tags[0] === p.tags[0] && close(o, p) && (squash(o.name).includes(squash(p.name)) || squash(p.name).includes(squash(o.name))));
      if (!dup) out.push(p);
      else if (dup.setting === 'unknown' && p.setting !== 'unknown') dup.setting = p.setting;
    }
    return out;
  }

  // Places are kept in half-degree tiles (public/places/<region>/<lat>_<lon>.json). cellOf names a point's tile;
  // cellsAround names every tile a circle of `km` around a point touches.
  const cellOf = (lat, lon) => `${(Math.floor(lat * 2) / 2).toFixed(1)}_${(Math.floor(lon * 2) / 2).toFixed(1)}`;
  function cellsAround(lat, lon, radius) {
    const dLat = radius / 111;
    const dLon = radius / (111 * Math.max(0.2, Math.cos(rad(lat))));
    const out = new Set();
    for (let a = Math.floor((lat - dLat) * 2) / 2; a <= lat + dLat; a += 0.5) for (let o = Math.floor((lon - dLon) * 2) / 2; o <= lon + dLon; o += 0.5) out.add(cellOf(a + 0.01, o + 0.01));
    return [...out];
  }
  const inBox = (b, lat, lon) => !!b && lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3];
  // Does a circle of `radius` km around a point reach into box b ([south, west, north, east])?
  function boxNear(b, lat, lon, radius) {
    if (!b) return false;
    const dLat = radius / 111;
    const dLon = radius / (111 * Math.max(0.2, Math.cos(rad(lat))));
    return lat + dLat >= b[0] && lat - dLat <= b[2] && lon + dLon >= b[1] && lon - dLon <= b[3];
  }

  const api = { PLACES, known, merge, cellOf, cellsAround, inBox, boxNear, OVERPASS, RADII, overpassQuery, shapeElement, shapeAll, INTERESTS, km, inSeason, hoursOn, recommend, badges, day };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FliskTrips = api; // the page, and the Worker (src/dayout.js imports this file for its side effect)
})(typeof self !== 'undefined' ? self : this);
