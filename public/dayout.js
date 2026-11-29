// "Day out ideas" on maps.flisk.si: who is going (adults, each child's age), the day, the weather and what you feel
// like, and the places from public/trips.js that fit, as a list and as numbered pins. Uses window.FliskMaps (app.js).
(() => {
  const M = window.FliskMaps;
  const T = window.FliskTrips;
  if (!M || !T) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const btn = document.getElementById('dayout');
  const panel = M.panel;

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nextSaturday = () => {
    const d = new Date();
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
    return iso(d);
  };
  const plusDays = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  // Who is going, the weather and what you feel like rarely change between visits: each is remembered in this
  // browser and, once set, shown as one line with "Change". Only the day stays open.
  const KEY = 'flisk-maps-dayout';
  const PICKS = ['auto', 'sun', 'cloud', 'rain'];
  const SECTIONS = ['who', 'wx', 'want'];
  const saved = (() => {
    try {
      const g = JSON.parse(localStorage.getItem(KEY) || 'null');
      const okAge = (a) => Number.isInteger(a) && a >= 0 && a <= 17;
      const wants = new Set(T.INTERESTS.map(([k]) => k));
      if (!g || !Number.isInteger(g.adults) || g.adults < 1 || g.adults > 20 || !Array.isArray(g.kids) || g.kids.length > 10 || !g.kids.every(okAge)) return null;
      return {
        adults: g.adults,
        kids: g.kids,
        pick: PICKS.includes(g.pick) ? g.pick : 'auto',
        want: Array.isArray(g.want) ? g.want.filter((w) => wants.has(w)) : [],
        done: Array.isArray(g.done) ? g.done.filter((d) => SECTIONS.includes(d)) : [],
      };
    } catch {
      return null;
    }
  })();
  const S = {
    adults: saved?.adults ?? 2,
    kids: saved?.kids ?? [],
    pick: saved?.pick ?? 'auto',
    want: saved?.want ?? [],
    done: new Set(saved?.done ?? []),
    date: nextSaturday(),
    from: null,
    forecast: null,
    open: false,
    km: 25,
    places: T.PLACES,
    nearby: null,
    more: false,
  };
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ adults: S.adults, kids: S.kids, pick: S.pick, want: S.want, done: [...S.done] }));
    } catch {}
  };
  const groupLine = () => {
    const a = `${S.adults} ${S.adults === 1 ? 'adult' : 'adults'}`;
    if (!S.kids.length) return a;
    const ages = S.kids.map((x) => (x === 0 ? 'under 1' : String(x))).join(', ');
    return `${a}, ${S.kids.length} ${S.kids.length === 1 ? 'child' : 'children'} (${ages})`;
  };
  let pins = [];
  let asked = '';
  let askedNear = '';
  const SHOW = 20;
  const RADII = T.RADII;

  // Real places around "from". Where we have built place tiles they come from there, fast and always: the Netherlands
  // in public/places/nl/, the rest of the world in /places/w/, which a nightly job fills in region by region from
  // OpenStreetMap (.github/workflows/places.yml). Elsewhere from Overpass, which asks browser tools, not servers, to use
  // it and is often busy: one query per ~2 km square and radius, kept for the session. Then merged with the hand-checked list.
  const LOCAL = ['nl'];
  const stored = (k) => {
    try {
      return JSON.parse(sessionStorage.getItem(k) || 'null');
    } catch {
      return null;
    }
  };
  const getJson = async (u) => {
    try {
      const r = await fetch(u);
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  // Each region: { base, bbox, cells? } (cells come with the region's own index, asked for only when it is near).
  let regions = null;
  const regionIndex = {};
  async function fromTiles(lat, lon, km) {
    if (!regions) {
      const [local, world] = await Promise.all([Promise.all(LOCAL.map((r) => getJson(`/places/${r}/index.json`))), getJson('/places/w/index.json')]);
      regions = [
        ...local.filter(Boolean).map((i) => ({ base: `/places/${i.region}/`, bbox: i.bbox, cells: i.cells })),
        ...Object.entries(world?.regions || {}).map(([id, r]) => ({ base: `/places/w/${id}/`, bbox: r.bbox })),
      ];
    }
    const near = regions.filter((r) => T.boxNear(r.bbox, lat, lon, km));
    if (!near.some((r) => T.inBox(r.bbox, lat, lon))) return null;
    const want = T.cellsAround(lat, lon, km);
    const lists = await Promise.all(
      near.map(async (r) => {
        const cells = r.cells || (regionIndex[r.base] ||= getJson(`${r.base}index.json`).then((i) => i?.cells || []));
        const have = (await cells).filter((c) => want.includes(c));
        const tiles = await Promise.all(have.map((c) => getJson(`${r.base}${c}.json`)));
        return tiles.some((t) => !t) ? null : tiles.flat();
      }),
    );
    if (lists.some((l) => !l)) return null;
    const seen = new Set();
    return lists.flat().filter((p) => !seen.has(p.id) && seen.add(p.id) && (p.tags[0] !== 'playground' || T.km({ lat, lon }, p) <= 15) && T.km({ lat, lon }, p) <= km);
  }
  async function overpass(lat, lon, km) {
    const body = `data=${encodeURIComponent(T.overpassQuery(lat, lon, km))}`;
    for (const url of T.OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20000) });
        if (r.ok) return T.shapeAll(await r.json());
      } catch {}
    }
    return null;
  }
  async function loadNearby() {
    const la = Math.round(S.from.lat * 50) / 50;
    const lo = Math.round(S.from.lon * 50) / 50;
    const key = `dayout:v1:${la},${lo},${S.km}`;
    if (askedNear === key) return;
    askedNear = key;
    let places = await fromTiles(S.from.lat, S.from.lon, S.km);
    if (askedNear !== key) return;
    if (!places) places = stored(key);
    if (!places) {
      S.nearby = 'loading';
      if (S.open) paint();
      places = await overpass(la, lo, S.km);
      if (askedNear !== key) return;
      if (places) {
        try {
          sessionStorage.setItem(key, JSON.stringify(places));
        } catch {}
      }
    }
    S.nearby = places ? places.length : 'failed';
    if (!places) askedNear = ''; // a later open tries again
    S.places = T.merge(places || []);
    if (S.open) paint();
  }

  const weather = () => (S.pick === 'auto' ? S.forecast?.weather || 'unknown' : S.pick);

  async function loadForecast() {
    const at = S.from;
    const key = `${at.lat.toFixed(1)},${at.lon.toFixed(1)},${S.date}`;
    if (asked === key) return;
    asked = key;
    S.forecast = { loading: true };
    paint();
    try {
      const r = await fetch(`/api/weather?lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}&date=${S.date}`);
      const j = r.ok ? await r.json() : null;
      if (asked === key) S.forecast = j || { weather: 'unknown' };
    } catch {
      if (asked === key) S.forecast = { weather: 'unknown' };
    }
    if (S.open) paint();
  }

  // A logo per place: the site's own icon (the same icon service search.flisk.si uses), and an emoji for the kind
  // of place underneath, which shows when the icon is missing or blocked.
  const KIND_ICON = {
    'Theme park': '🎢', 'Swimming pool': '🏊', 'Water park': '🏊', 'Safari park': '🦒', 'Zoo': '🦁', 'Petting farm': '🐐', 'Aquarium': '🐠', 'Model world': '🏘️',
    'Museum': '🏛️', 'Ice rink': '⛸️', 'Recreation farm': '🐐', 'Playground': '🛝', 'Indoor playground': '🧸', 'Climbing': '🧗', 'Bowling': '🎳', 'Trampoline park': '🤸', 'Sight': '⭐', 'National park': '🏞️',
  };
  const host = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };
  const logo = (p, n) => {
    const h = p.logo === false ? '' : host(p.web);
    const img = h ? `<img src="https://icons.duckduckgo.com/ip3/${esc(h)}.ico" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
    return `<span class="logo" aria-hidden="true">${KIND_ICON[p.kind] || '📍'}${img}<span class="n">${n}</span></span>`;
  };

  const WX = { sun: 'Sunny', cloud: 'Cloudy', rain: 'Rain' };
  function forecastLine() {
    if (S.pick !== 'auto') return S.pick === 'rain' ? 'Outdoor-only places are hidden, indoor ones come first.' : 'Outdoor places stay in the list.';
    const f = S.forecast;
    if (!f || f.loading) return 'Getting the forecast…';
    if (f.weather === 'unknown') return 'No forecast for that day yet (it covers about two weeks ahead). Nothing is hidden for the weather.';
    const bits = [`Forecast: ${WX[f.weather].toLowerCase()}`];
    if (Number.isFinite(f.rain)) bits.push(`${f.rain}% chance of rain`);
    if (Number.isFinite(f.tmax)) bits.push(`up to ${f.tmax}°C`);
    return `${bits.join(', ')}.${f.weather === 'rain' ? ' Outdoor-only places are hidden.' : ''}`;
  }

  function clearPins() {
    pins.forEach((p) => p.remove());
    pins = [];
  }
  function drawPins(fits, hidden) {
    clearPins();
    const add = (p, label, on) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `tpin${on ? '' : ' off'}`;
      el.textContent = label;
      el.setAttribute('aria-label', p.name);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        go(p);
      });
      pins.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(M.map));
    };
    hidden.forEach((p) => add(p, '', false));
    fits.forEach((p, i) => add(p, String(i + 1), true));
  }

  function go(p) {
    S.open = false;
    btn.setAttribute('aria-expanded', 'false');
    M.select({ name: p.name, address: p.address, kind: p.kind, lat: p.lat, lon: p.lon });
  }

  function paint() {
    const w = weather();
    const res = T.recommend({ from: S.from, km: S.km, date: S.date, kids: S.kids, adults: S.adults, weather: w, want: S.want }, S.places);
    const shown = S.more ? res.fits : res.fits.slice(0, SHOW);
    drawPins(shown, []);
    const kids = S.kids
      .map(
        (a, i) => `<div class="kid"><span>Child ${i + 1}</span><div class="step"><button type="button" class="rb" data-t="kid-:${i}" aria-label="Younger">−</button><b>${a === 0 ? 'Under 1' : `${a} ${a === 1 ? 'year' : 'years'}`}</b><button type="button" class="rb" data-t="kid+:${i}" aria-label="Older">+</button><button type="button" class="ib" data-t="kidx:${i}" aria-label="Remove child ${i + 1}">✕</button></div></div>`,
      )
      .join('');
    const who = res.youngest != null ? `${res.people} people. The youngest is ${res.youngest}, so every place here is fine from that age.` : `${res.people} ${res.people === 1 ? 'adult' : 'adults'}, no age limit.`;
    const shut1 = (title, line, key) => `<section class="whodone"><h3>${title}</h3><div class="kid"><span>${esc(line)}</span><button type="button" class="lnk" data-t="edit:${key}" aria-label="Change ${title.toLowerCase()}">Change</button></div></section>`;
    const whoSec = S.done.has('who')
      ? shut1("Who's going", groupLine(), 'who')
      : `<section><h3>Who's going</h3><div class="kid"><span>Adults</span><div class="step"><button type="button" class="rb" data-t="ad-" aria-label="One adult fewer">−</button><b>${S.adults}</b><button type="button" class="rb" data-t="ad+" aria-label="One adult more">+</button></div></div>${kids}<button type="button" class="add" data-t="kid">+ Add a child</button><p class="who">${esc(who)}</p><button type="button" class="done" data-t="done:who">Done</button></section>`;
    const days = [
      ['Today', plusDays(0)],
      ['Tomorrow', plusDays(1)],
      ['Saturday', nextSaturday()],
    ]
      .filter(([, d], i, a) => a.findIndex(([, x]) => x === d) === i) // on a Friday, tomorrow is Saturday: show it once
      .map(([t, d]) => `<button type="button" class="seg${S.date === d ? ' on' : ''}" data-t="day:${d}" aria-pressed="${S.date === d}">${t}</button>`)
      .join('');
    const wx = ['auto', 'sun', 'cloud', 'rain'].map((k) => `<button type="button" class="seg${S.pick === k ? ' on' : ''}" data-t="wx:${k}" aria-pressed="${S.pick === k}">${k === 'auto' ? 'Forecast' : WX[k]}</button>`).join('');
    const wxLine = S.pick === 'auto' ? forecastLine() : `${WX[S.pick]}. ${forecastLine()}`;
    const wxSec = S.done.has('wx')
      ? shut1('Weather', wxLine, 'wx')
      : `<section><h3>Weather</h3><div class="segs">${wx}</div><p class="who">${esc(forecastLine())}</p></section>`;
    const wantLine = S.want.length ? T.INTERESTS.filter(([k]) => S.want.includes(k)).map(([, t]) => t).join(', ') : 'Anything';
    const want = T.INTERESTS.map(([k, t]) => `<button type="button" class="chip${S.want.includes(k) ? ' on' : ''}" data-t="want:${k}" aria-pressed="${S.want.includes(k)}">${esc(t)}</button>`).join('');
    const seasonal = res.fits.filter((p) => p.seasonal);
    const band = seasonal.length ? `<div class="season"><b>Only this season</b><span>Open around your day and gone in a few weeks, so they come first.</span>${seasonal.map((p) => `<button type="button" data-t="go:${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>` : '';
    const radius = RADII.map((k) => `<button type="button" class="seg${S.km === k ? ' on' : ''}" data-t="km:${k}" aria-pressed="${S.km === k}">${k} km</button>`).join('');
    const status = S.nearby === 'loading' ? '<p class="who"><span class="spin"></span> Finding playgrounds, pools, zoos and more around you…</p>' : S.nearby === 'failed' ? '<p class="who">The map\'s places could not be loaded just now, so only our hand-checked places are shown.</p>' : '';
    const list = res.fits.length
      ? `<ol class="tlist">${shown
          .map(
            (p, i) => `<li><button type="button" data-t="go:${esc(p.id)}">${logo(p, i + 1)}<span class="tb"><b>${esc(p.name)}</b><small>${esc(p.kind)}${p.town ? ` · ${esc(p.town)}` : ''} · ${p.km} km away</small><span class="badges">${T.badges(p, w)
              .map((b) => `<span class="badge ${b.tone}">${esc(b.text)}</span>`)
              .join('')}</span>${p.note ? `<span class="why">${esc(p.note)}</span>` : p.hours ? `<span class="why">Hours on the map: ${esc(p.hours)}</span>` : ''}</span></button></li>`,
          )
          .join('')}</ol>${res.fits.length > shown.length ? `<button type="button" class="add" data-t="more">Show all ${res.fits.length}</button>` : ''}`
      : S.nearby === 'loading' ? '' : '<p class="none">Nothing fits all of you. Pick fewer things, a wider radius, or see below why places were left out.</p>';
    const out = res.hidden.filter((p) => p.why !== 'Not what you picked').slice(0, 12); // "not what you picked" would list half the map
    const hid = out.length ? `<div class="hid"><div class="fh">Left out, and why</div>${out.map((p) => `<div><span>${esc(p.name)}</span><small>${esc(p.why)}</small></div>`).join('')}</div>` : '';
    panel.innerHTML = `<div class="trip"><div class="th"><h2>Day out ideas</h2><button class="ib" data-t="close" aria-label="Close day out ideas">✕</button></div>
<p class="from">Near ${S.from.mine ? 'you' : 'the middle of the map'}${S.from.mine ? '' : ' · <button type="button" class="lnk" data-t="me">use my location</button>'}</p><div class="segs">${radius}</div>
${whoSec}
<section><h3><label for="tdate">When</label></h3><div class="segs days">${days}</div><input id="tdate" type="date" value="${S.date}" min="${iso(new Date())}"></section>
${wxSec}
${S.done.has('want') ? shut1('What do you feel like?', wantLine, 'want') : `<section><h3>What do you feel like?</h3><div class="chips">${want}</div><button type="button" class="done" data-t="done:want">Done</button></section>`}
<section><h3>Suggested for you${res.fits.length ? ` <small>${res.fits.length} within ${S.km} km</small>` : ''}</h3>${status}${band}${list}${hid}</section>
<p class="note">Places come from OpenStreetMap, with ages, indoor or outdoor and seasons as the map has them; a few are checked by hand. Check opening times before you go.</p></div>`;
    panel.hidden = false;
  }

  function open() {
    S.open = true;
    btn.setAttribute('aria-expanded', 'true');
    if (!S.from) S.from = M.here();
    paint();
    void loadForecast();
    void loadNearby();
    // "Near me": ask for the position once; until (or unless) it comes, the middle of the map stands in.
    if (!S.from.mine && !S.askedMe) {
      S.askedMe = true;
      void M.locate().then((ok) => {
        if (!ok || !S.open) return;
        S.from = M.here();
        void loadForecast();
        void loadNearby();
        paint();
      });
    }
  }
  function shut() {
    S.open = false;
    btn.setAttribute('aria-expanded', 'false');
    clearPins();
    panel.hidden = true;
    panel.innerHTML = '';
  }

  btn.addEventListener('click', () => (S.open && panel.querySelector('.trip') ? shut() : open())); // a place card may have taken the panel
  // A place without an icon: drop the broken image so the kind emoji under it shows.
  panel.addEventListener('error', (e) => (e.target.tagName === 'IMG' && e.target.closest('.logo') ? e.target.remove() : null), true);
  panel.addEventListener('change', (e) => {
    if (S.open && e.target.id === 'tdate' && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
      S.date = e.target.value;
      paint();
      void loadForecast();
    }
  });
  panel.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (!S.open || !t) return;
    const [k, v] = t.split(':');
    const i = Number(v);
    if (k === 'close') return shut();
    if (k === 'ad-') S.adults = Math.max(1, S.adults - 1);
    if (k === 'ad+') S.adults = Math.min(20, S.adults + 1);
    if (k === 'kid') S.kids.push(5);
    if (k === 'kid-') S.kids[i] = Math.max(0, S.kids[i] - 1);
    if (k === 'kid+') S.kids[i] = Math.min(17, S.kids[i] + 1);
    if (k === 'kidx') S.kids.splice(i, 1);
    if (k === 'edit' && SECTIONS.includes(v)) {
      S.done.delete(v);
      save();
    }
    if (k === 'done' && SECTIONS.includes(v)) {
      S.done.add(v);
      save();
    }
    if (k === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v !== S.date) {
      S.date = v;
      void loadForecast();
    }
    if (k === 'wx' && PICKS.includes(v)) {
      S.pick = v; // one choice, so picking it is the same as Done
      S.done.add('wx');
      save();
    }
    if (k === 'more') S.more = true;
    if (k === 'km' && RADII.includes(Number(v))) {
      S.km = Number(v);
      S.more = false;
      void loadNearby();
    }
    if (k === 'want') S.want = S.want.includes(v) ? S.want.filter((x) => x !== v) : [...S.want, v];
    if (k === 'go') {
      const p = S.places.find((x) => x.id === v);
      if (p) go(p);
      return;
    }
    if (k === 'me') {
      if (await M.locate()) {
        S.from = M.here();
        void loadForecast();
        void loadNearby();
      }
    }
    if (S.open) paint();
  });
})();
