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
  const KIND_ICON = { 'Theme park': '🎢', 'Swimming pool': '🏊', 'Safari park': '🦒', 'Model world': '🏘️', 'Ice rink': '⛸️', 'Recreation farm': '🐐', 'Indoor playground': '🛝', 'Trampoline park': '🤸' };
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
    const res = T.recommend({ from: S.from, date: S.date, kids: S.kids, adults: S.adults, weather: w, want: S.want });
    drawPins(res.fits, res.hidden);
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
    const list = res.fits.length
      ? `<ol class="tlist">${res.fits
          .map(
            (p, i) => `<li><button type="button" data-t="go:${esc(p.id)}">${logo(p, i + 1)}<span class="tb"><b>${esc(p.name)}</b><small>${esc(p.kind)} · ${p.km} km away</small><span class="badges">${T.badges(p, w)
              .map((b) => `<span class="badge ${b.tone}">${esc(b.text)}</span>`)
              .join('')}</span><span class="why">${esc(p.note)}</span></span></button></li>`,
          )
          .join('')}</ol>`
      : '<p class="none">Nothing fits all of you. Pick fewer things, or see below why places were left out.</p>';
    const hid = res.hidden.length ? `<div class="hid"><div class="fh">Left out, and why</div>${res.hidden.map((p) => `<div><span>${esc(p.name)}</span><small>${esc(p.why)}</small></div>`).join('')}</div>` : '';
    panel.innerHTML = `<div class="trip"><div class="th"><h2>Day out ideas</h2><button class="ib" data-t="close" aria-label="Close day out ideas">✕</button></div>
<p class="from">From ${S.from.mine ? 'your location' : 'the middle of the map'}${S.from.mine ? '' : ' · <button type="button" class="lnk" data-t="me">use my location</button>'}</p>
${whoSec}
<section><h3><label for="tdate">When</label></h3><div class="segs days">${days}</div><input id="tdate" type="date" value="${S.date}" min="${iso(new Date())}"></section>
${wxSec}
${S.done.has('want') ? shut1('What do you feel like?', wantLine, 'want') : `<section><h3>What do you feel like?</h3><div class="chips">${want}</div><button type="button" class="done" data-t="done:want">Done</button></section>`}
<section><h3>Suggested for you</h3>${band}${list}${hid}</section>
<p class="note">Places on this list have extra facts (ages, indoor or outdoor, season) checked by hand. Check opening times before you go.</p></div>`;
    panel.hidden = false;
  }

  function open() {
    S.open = true;
    btn.setAttribute('aria-expanded', 'true');
    if (!S.from) S.from = M.here();
    paint();
    void loadForecast();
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
    if (k === 'want') S.want = S.want.includes(v) ? S.want.filter((x) => x !== v) : [...S.want, v];
    if (k === 'go') {
      const p = T.PLACES.find((x) => x.id === v);
      if (p) go(p);
      return;
    }
    if (k === 'me') {
      if (await M.locate()) {
        S.from = M.here();
        asked = '';
        void loadForecast();
      }
    }
    if (S.open) paint();
  });
})();
