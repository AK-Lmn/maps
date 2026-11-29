// maps.flisk.si in the browser: MapLibre + OpenFreeMap, a place card, directions, satellite, and the search bar
// (search.flisk.si/embed in a frame) that sends us the place the user picked.
(() => {
  const C = window.FLISK_MAPS;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    dir: svg('<path d="M12 2 22 12 12 22 2 12z"/><path d="M9 13v-2h5l-2-2m2 2-2 2"/>'),
    share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    sparkle: svg('<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
    pin: svg('<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>'),
    copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>', 18),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    car: svg('<path d="M5 17h14M6 17v2M18 17v2M4 13l2-6h12l2 6v4H4z"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/>', 18),
    bike: svg('<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l2 8"/>', 18),
    foot: svg('<circle cx="13" cy="4" r="2"/><path d="m9 22 2-7 3 3v4M8 12l3-4 4 2 3 3M11 8l-1 5"/>', 18),
    back: svg('<path d="M15 18l-6-6 6-6"/>', 18),
    web: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    phone: svg('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
    access: svg('<circle cx="12" cy="4" r="2"/><path d="M12 7v6h5l2 5M12 13l-4 1a5 5 0 1 0 6 5"/>'),
    up: (deg, n = 22) => `<span class="arr" style="transform:rotate(${deg}deg)">${svg('<path d="M12 20V5M5 12l7-7 7 7"/>', n)}</span>`,
    cross: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  };

  const hadView = location.hash.includes('map='); // read before MapLibre writes its own hash
  const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/liberty',
    center: [14.5058, 46.0569],
    zoom: 12,
    hash: 'map',
    attributionControl: { compact: true, customAttribution: 'Search by <a href="https://photon.komoot.io">Photon</a> · Routes by <a href="https://routing.openstreetmap.de">FOSSGIS</a>' },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
  const geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false, showAccuracyCircle: true });
  map.addControl(geo, 'bottom-right');
  map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
  // MapLibre opens the compact credits on load; on a phone they cover the scale bar, so they start folded there.
  map.once('load', () => {
    if (window.innerWidth <= 640) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  });
  let me = null; // the user's last known position [lon, lat]
  geo.on('geolocate', (e) => (me = [e.coords.longitude, e.coords.latitude]));

  const toast = (t) => {
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = t;
    $('#app').appendChild(d);
    setTimeout(() => d.remove(), 2200);
  };

  // ---- the search frame ----
  const frame = $('#sb');
  const toFrame = (m) => frame.contentWindow?.postMessage({ source: 'flisk-maps', ...m }, C.search);
  const sendCenter = () => {
    const c = map.getCenter();
    toFrame({ type: 'center', lat: c.lat, lon: c.lng });
  };
  frame.addEventListener('load', sendCenter);
  map.on('moveend', sendCenter);
  window.addEventListener('message', (e) => {
    if (e.origin !== C.search || !e.data || e.data.source !== 'flisk-search') return;
    const d = e.data;
    if (d.type === 'height' && Number.isFinite(d.h)) frame.style.height = `${Math.min(Math.max(d.h, 48), 560)}px`;
    if (d.type === 'place' && d.place && Number.isFinite(d.place.lat) && Number.isFinite(d.place.lon)) select(clean(d.place), { fly: true });
    if (d.type === 'clear') close();
  });
  const clean = (p) => ({ name: String(p.name || 'Dropped pin').slice(0, 120), address: String(p.address || '').slice(0, 200), kind: String(p.kind || '').slice(0, 40), lat: +p.lat, lon: +p.lon, osm: /^[NWR]\d{1,12}$/.test(p.osm) ? p.osm : '', town: String(p.town || '').slice(0, 80) });

  // ---- the selected place ----
  const marker = new maplibregl.Marker({ color: '#ea4335' });
  const start = new maplibregl.Marker({ color: '#5f6368', scale: 0.7 });
  let current = null;
  let inDir = false; // the directions panel owns the card; a late place lookup must not paint over it
  let routeData = null; // the route on screen
  let routes = []; // that route and its alternatives
  let reports = []; // live road reports from users
  const KIND = { closed: 'Road closed', blocked: 'Blocked', works: 'Road works', accident: 'Accident' };
  const panel = $('#panel');
  // A site with no icon: /api/icon answers 404, and the link shows without a broken image.
  panel.addEventListener('error', (e) => (e.target.tagName === 'IMG' && e.target.classList.contains('fav') ? e.target.remove() : null), true);
  const fmt = (n) => n.toFixed(5);
  const placeLink = (p) => `${C.self}/?place=${fmt(p.lat)},${fmt(p.lon)}&name=${encodeURIComponent(p.name)}${p.address ? `&address=${encodeURIComponent(p.address)}` : ''}#map=${Math.max(15, Math.round(map.getZoom()))}/${fmt(p.lat)}/${fmt(p.lon)}`;
  const chatLink = (q) => `${C.chat}/?mode=search&q=${encodeURIComponent(q)}`;

  const host = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };
  const safe = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
  const favicon = (u) => `/api/icon?host=${encodeURIComponent(host(u))}`;
  const DAY = { Mo: 'Monday', Tu: 'Tuesday', We: 'Wednesday', Th: 'Thursday', Fr: 'Friday', Sa: 'Saturday', Su: 'Sunday', PH: 'Public holidays' };
  const nice = (line) => line.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAY[d]).replace(/-/g, '–');

  // d: undefined while the details load, null when there are none, else { website, phone, hours, photos, ... }.
  function renderPlace(p, d) {
    const what = p.address ? `${p.name}, ${p.address}` : p.name;
    const k = window.FliskTrips?.known(p); // a place on the day-out list: its own facts (ages, indoor, season)
    const web = safe(d?.website) || (d !== undefined && k ? safe(k.web) : '');
    const photos = (d?.photos || []).filter((x) => safe(x.src));
    const strip = photos.length ? `<div class="photos">${photos.map((x) => `<a href="${esc(safe(x.href) || x.src)}" target="_blank" rel="noopener" title="${esc(x.credit || '')}"><img src="${esc(x.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>`).join('')}</div>` : d === undefined && p.name !== 'Dropped pin' ? '<div class="photos loading"><i></i><i></i><i></i></div>' : '';
    const facts = k
      ? `<div class="facts"><div class="fh">Day out</div><div class="badges">${FliskTrips.badges({ ...k, seasonal: FliskTrips.inSeason(k, new Date().toISOString().slice(0, 10)) === true }, 'sun').map((b) => `<span class="badge ${b.tone}">${esc(b.text)}</span>`).join('')}${k.tags.map((t) => `<span class="badge">${esc((FliskTrips.INTERESTS.find((i) => i[0] === t) || [t, t])[1])}</span>`).join('')}</div><p>${esc(k.note)}</p>${k.aka?.length && k.name.toLowerCase() !== p.name.toLowerCase() ? `<p class="aka">Also known as ${esc(k.name)}</p>` : ''}</div>`
      : '';
    const desc = d?.description ? `<p class="desc">${esc(d.description)}${d.descriptionFrom ? ` <a href="${esc(safe(d.descriptionFrom.url))}" target="_blank" rel="noopener">${esc(d.descriptionFrom.name)}</a>` : ''}</p>` : '';
    const acts = [
      `<button class="act main" data-a="dir"><span>${I.dir}</span>Directions</button>`,
      web ? `<a class="act" target="_blank" rel="noopener" href="${esc(web)}"><span>${I.web}</span>Website</a>` : '',
      d?.phone ? `<a class="act" href="tel:${esc(d.phone.replace(/[^\d+]/g, ''))}"><span>${I.phone}</span>Call</a>` : '',
      `<button class="act" data-a="share"><span>${I.share}</span>Share</button>`,
      `<button class="act" data-a="report"><span>${svg('<path d="M12 3 2 21h20zM12 10v5M12 18v.5"/>')}</span>Report</button>`,
      `<a class="act" target="_blank" rel="noopener" href="${esc(`${C.search}/?q=${encodeURIComponent(what)}`)}"><span>${I.search}</span>Search</a>`,
      `<a class="act adv" target="_blank" rel="noopener" href="${esc(chatLink(`Tell me about ${what}`))}" title="Advanced search with chat.flisk.si"><span>${I.sparkle}</span>Ask</a>`,
    ].join('');
    const hours = d?.hours?.length
      ? `<details class="row hours">${I.clock}<summary>${esc(nice(d.hours[0]))}${d.hours.length > 1 ? ' <small>more hours</small>' : ''}</summary><ul>${d.hours.map((h) => `<li>${esc(nice(h))}</li>`).join('')}</ul></details>`
      : '';
    const rows = [
      d?.address || p.address ? `<div class="row">${I.pin}<span>${esc(d?.address || p.address)}</span></div>` : '',
      hours,
      web ? `<a class="row link" href="${esc(web)}" target="_blank" rel="noopener"><img class="fav" src="${esc(favicon(web))}" alt="">${esc(host(web))}${d.websiteFrom === 'web' ? '<small>found on the web</small>' : ''}</a>` : '',
      d?.phone ? `<a class="row link" href="tel:${esc(d.phone.replace(/[^\d+]/g, ''))}">${I.phone}<span>${esc(d.phone)}</span></a>` : '',
      d?.email ? `<a class="row link" href="mailto:${esc(d.email)}">${I.mail}<span>${esc(d.email)}</span></a>` : '',
      d?.wheelchair ? `<div class="row">${I.access}<span>Wheelchair access: ${esc(d.wheelchair)}</span></div>` : '',
      `<div class="row">${I.cross}<span>${fmt(p.lat)}, ${fmt(p.lon)}</span><button class="ib" data-a="copy" aria-label="Copy coordinates">${I.copy}</button></div>`,
      d === undefined && p.name !== 'Dropped pin' ? '<div class="row muted"><span class="spin"></span><span>Looking up website, phone and photos…</span></div>' : '',
    ].join('');
    panel.innerHTML = `${strip}<div class="ph"><h1>${esc(p.name)}</h1><div class="kind">${esc(p.kind || 'Place')}</div><button class="ib x" data-a="close" aria-label="Close">${I.x}</button>${desc}</div>${facts}
<div class="acts">${acts}</div><div class="rows">${rows}</div>
<div class="note">Map data © OpenStreetMap contributors${photos.length ? ' · Photos link to their source' : ''}</div>`;
    panel.hidden = false;
  }

  // Website, phone, hours and photos come from search.flisk.si, which pieces them together from OpenStreetMap, the
  // place's own website, Wikidata/Wikipedia and Wikimedia Commons.
  async function loadDetails(p) {
    if (p.name === 'Dropped pin') return renderPlace(p, null);
    try {
      const qs = new URLSearchParams({ name: p.name, lat: fmt(p.lat), lon: fmt(p.lon) });
      if (p.osm) qs.set('osm', p.osm);
      if (p.town) qs.set('town', p.town);
      const r = await fetch(`${C.search}/api/details?${qs}`);
      const d = r.ok ? await r.json() : null;
      if (current === p && !inDir) renderPlace(p, d);
    } catch {
      if (current === p && !inDir) renderPlace(p, null);
    }
  }

  // The open place lives in the address bar (?place=&name=&address=&osm=), next to MapLibre's #map= view, so a reload
  // or a copied URL opens it again. MapLibre rewrites only the hash and keeps this part.
  function keepInUrl(p) {
    const u = new URL(location.href);
    for (const k of ['place', 'name', 'address', 'kind', 'osm', 'q', 'from', 'fname', 'mode']) u.searchParams.delete(k);
    if (p) {
      u.searchParams.set('place', `${fmt(p.lat)},${fmt(p.lon)}`);
      if (p.name !== 'Dropped pin') u.searchParams.set('name', p.name);
      if (p.address) u.searchParams.set('address', p.address);
      if (p.kind) u.searchParams.set('kind', p.kind);
      if (p.osm) u.searchParams.set('osm', p.osm);
    }
    history.replaceState(history.state, '', u);
  }

  const BROAD = /city|town|village|suburb|admin|state|country|county|region|municipality|province/i; // a whole area: show it, not one street
  async function select(p, { fly = false, lookup = false } = {}) {
    current = p;
    keepInUrl(p);
    pickingStart = false;
    inDir = false;
    clearRoute();
    marker.setLngLat([p.lon, p.lat]).addTo(map);
    if (fly) map.flyTo({ center: [p.lon, p.lat], zoom: BROAD.test(p.kind) ? 12 : Math.max(map.getZoom(), 15), essential: true, offset: window.innerWidth > 640 ? [210, 0] : [0, -window.innerHeight * 0.2] }); // keep the pin out from under the card
    renderPlace(p);
    if (!lookup) return loadDetails(p);
    try {
      const r = await fetch(`${C.search}/api/reverse?lat=${fmt(p.lat)}&lon=${fmt(p.lon)}`);
      const j = await r.json();
      if (current !== p || inDir) return;
      if (!j.place) return loadDetails(p);
      const near = clean({ ...j.place, lat: p.lat, lon: p.lon });
      const same = p.name === 'Dropped pin' || near.name.toLowerCase() === p.name.toLowerCase();
      if (p.name !== 'Dropped pin') near.name = p.name; // a name the map itself showed wins
      if (!same) near.osm = ''; // the nearest named thing is something else: its OSM id is not this place's
      if (!near.address && j.place.name !== near.name) near.address = j.place.name;
      if (p.kind && !same) near.kind = p.kind;
      current = near;
      keepInUrl(near);
      renderPlace(near);
      loadDetails(near);
    } catch {
      if (current === p) loadDetails(p);
    }
  }

  function close() {
    current = null;
    keepInUrl(null);
    pickingStart = false;
    inDir = false;
    panel.hidden = true;
    panel.innerHTML = '';
    marker.remove();
    clearRoute();
  }

  // A click on the map: a named point of interest under the cursor wins, else what is at that point.
  // While directions are open, a click sets the start instead.
  let pickingStart = false;
  map.on('click', (e) => {
    const f = map.queryRenderedFeatures(e.point).find((x) => x.layer.type === 'symbol' && x.properties?.name && x.geometry?.type === 'Point');
    let p;
    if (f) {
      const [lon, lat] = f.geometry.coordinates;
      const kind = String(f.properties.class || f.properties.subclass || '').replace(/_/g, ' ');
      p = clean({ name: f.properties.name, kind: kind && kind[0].toUpperCase() + kind.slice(1), lat, lon });
    } else {
      p = clean({ name: 'Dropped pin', lat: e.lngLat.lat, lon: e.lngLat.lng });
    }
    if (pickingStart && current) {
      from = { name: f ? p.name : `${fmt(p.lat)}, ${fmt(p.lon)}`, lon: p.lon, lat: p.lat };
      if (!f) void nameStart(from); // fills in the address when it comes; failures keep the coordinates
      return directions();
    }
    select(p, { lookup: true });
  });
  map.on('mousemove', (e) => {
    const hit = map.queryRenderedFeatures(e.point).some((x) => x.layer.type === 'symbol' && x.properties?.name && x.geometry?.type === 'Point');
    map.getCanvas().style.cursor = hit ? 'pointer' : '';
  });

  // ---- directions ----
  let mode = 'car';
  let from = null; // { name, lon, lat }
  const ROUTE = 'route';
  const stepDot = new maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'stepdot' }) });
  let repMarks = [];
  function clearRoute() {
    start.remove();
    stepDot.remove();
    routeData = null;
    routes = [];
    repMarks.forEach((m) => m.remove());
    repMarks = [];
    if (map.getSource(ROUTE)) map.getSource(ROUTE).setData({ type: 'FeatureCollection', features: [] });
  }
  const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m / 10) * 10} m`);
  const mins = (s) => (s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.round((s % 86400) / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
  const eta = (s) => new Date(Date.now() + s * 1000).toLocaleString([], s >= 72000 ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
  const icon = (s, n) => (s.type === 'arrive' ? I.pin : s.ferry ? svg('<path d="M3 17c2 2 4 2 6 0s4-2 6 0 4 2 6 0M5 13l1-6h12l1 6zM12 7V3"/>', n) : I.up(FliskNav.arrow(s), n));

  // The route lives in the address bar next to the place (?from=lon,lat&fname=&mode=), so a reload or a copied link reopens it.
  function routeInUrl() {
    const u = new URL(location.href);
    for (const k of ['from', 'fname', 'mode']) u.searchParams.delete(k);
    if (from && routeData) {
      u.searchParams.set('from', `${fmt(from.lon)},${fmt(from.lat)}`);
      if (from.name) u.searchParams.set('fname', from.name);
      u.searchParams.set('mode', mode);
    }
    history.replaceState(history.state, '', u);
  }

  function renderDir(body) {
    const p = current;
    panel.innerHTML = `<div class="dir"><button class="back" data-a="back">${I.back}${esc(p.name)}</button>
<div class="modes">${['car', 'bike', 'foot'].map((m) => `<button data-mode="${m}" class="${m === mode ? 'on' : ''}">${I[m]}${{ car: 'Drive', bike: 'Cycle', foot: 'Walk' }[m]}</button>`).join('')}</div>
<div class="ends"><span class="dot"></span><form class="from" data-a="from"><input class="end" name="from" value="${esc(from ? from.name : '')}" placeholder="Type a start, or click the map" aria-label="Start" autocomplete="off" enterkeyhint="go"></form><button class="ib" data-a="me" title="Start from your location" aria-label="Start from your location">${svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', 18)}</button><span class="dot to"></span><span class="end">${esc(p.name)}</span><button class="ib" data-a="swap" title="Swap start and destination" aria-label="Swap start and destination">${svg('<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>', 18)}</button></div>${body || ''}</div>`;
    panel.hidden = false;
  }

  // A map click starts as coordinates; the address of that point replaces them when search.flisk.si answers.
  async function nameStart(st) {
    try {
      const r = await fetch(`${C.search}/api/reverse?lat=${fmt(st.lat)}&lon=${fmt(st.lon)}`);
      const pl = (await r.json()).place;
      const name = pl && [pl.name, pl.address].filter(Boolean)[0];
      if (!name || from !== st) return;
      st.name = name;
      const box = panel.querySelector('input[name="from"]');
      if (box && document.activeElement !== box) box.value = name;
    } catch {}
  }

  // A typed start: the first place search.flisk.si finds for it, nearest to the destination first.
  async function typedStart(text) {
    const q = text.trim();
    if (!q || !current) return;
    try {
      const r = await fetch(`${C.search}/api/places?q=${encodeURIComponent(q)}&lat=${fmt(current.lat)}&lon=${fmt(current.lon)}`);
      const pl = (await r.json()).places?.[0];
      if (!pl) return renderDir(`<div class="err">No place found for “${esc(q)}”</div>`);
      from = { name: pl.name, lon: +pl.lon, lat: +pl.lat };
      void directions();
    } catch {
      renderDir('<div class="err">Search failed, try again</div>');
    }
  }
  panel.addEventListener('submit', (e) => {
    if (!e.target.matches('form.from')) return;
    e.preventDefault();
    void typedStart(new FormData(e.target).get('from') || '');
  });

  // The route between two points: the JSON from /api/route, or { error }.
  async function getRoute(a, b) {
    const r = await fetch(`/api/route?profile=${mode}&from=${fmt(a.lon)},${fmt(a.lat)}&to=${fmt(b.lon)},${fmt(b.lat)}`);
    const j = await r.json();
    return r.ok ? j : { error: j.error || 'No route found' };
  }

  function drawRoute(j) {
    routeData = j;
    map.getSource(ROUTE).setData({ type: 'Feature', geometry: j.geometry, properties: {} });
  }

  async function directions() {
    if (!current) return;
    inDir = true;
    endNav();
    if (!from && me) from = { name: 'Your location', lon: me[0], lat: me[1] };
    renderDir(from ? '<div class="sum">Finding the best route…</div>' : '<div class="note" style="padding:8px 0">Type where you start and press Enter, tap the location button, or click the map.</div>');
    if (!from) return;
    start.setLngLat([from.lon, from.lat]).addTo(map);
    const dest = current;
    try {
      const j = await getRoute(from, dest);
      if (current !== dest) return;
      if (j.error) return renderDir(`<div class="err">${esc(j.error)}</div>`);
      await loadReports();
      if (current !== dest) return;
      routes = [j, ...(j.alts || [])];
      showRoute(0, true);
    } catch {
      renderDir('<div class="err">Routing failed, try again</div>');
    }
  }

  const ago = (t) => {
    const m = Math.max(1, Math.round((Date.now() - t) / 60000));
    return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
  };

  async function loadReports() {
    try {
      const r = await fetch('/api/reports');
      reports = r.ok ? (await r.json()).reports || [] : [];
    } catch {
      reports = [];
    }
    repMarks.forEach((m) => m.remove());
    repMarks = reports.map((r) => {
      const el = Object.assign(document.createElement('div'), { className: `rep ${r.kind}`, title: `${KIND[r.kind]}, ${ago(r.at)}${r.n > 1 ? `, seen by ${r.n}` : ''}`, textContent: '!' });
      return new maplibregl.Marker({ element: el }).setLngLat([r.lon, r.lat]).addTo(map);
    });
  }

  // Draw route k of the choices and list it, with what other drivers reported on it.
  function showRoute(k, fit = false) {
    const j = routes[k];
    drawRoute(j);
    routeInUrl();
    if (fit) {
      const b = new maplibregl.LngLatBounds();
      j.geometry.coordinates.forEach((c) => b.extend(c));
      map.fitBounds(b, { padding: { top: 60, bottom: 60, left: window.innerWidth > 640 ? 440 : 40, right: 60 }, maxZoom: 16 });
    }
    const hits = FliskNav.onRoute(j, reports);
    const clear = routes.findIndex((x) => !FliskNav.onRoute(x, reports).length);
    const warn = hits.length
      ? `<div class="alert"><b>Unverified: ${hits.map((h) => `${KIND[h.kind]} ${ago(h.at)}${h.n > 1 ? ` (seen by ${h.n})` : ''}`).join(' · ')}</b> on this route.${clear >= 0 ? ` <button class="lnk" data-alt="${clear}">Try another way</button>` : ' No other way avoids it.'}</div>`
      : '';
    const chips = routes.length > 1 ? `<div class="alts">${routes.map((x, i) => `<button data-alt="${i}" class="${i === k ? 'on' : ''}"><b>${mins(x.duration)}</b><small>${km(x.distance)}${FliskNav.onRoute(x, reports).length ? ' · ⚠' : ''}</small></button>`).join('')}</div>` : '';
    const ferry = j.steps.some((s) => s.ferry);
    const war = FliskNav.warZone(j);
    const danger = war ? `<div class="alert war"><b>Do not rely on this route in ${esc(war)}.</b> The map does not know which roads are destroyed, mined, closed or under fire, or where the checkpoints are. Use official local information.</div>` : '';
    renderDir(`${danger}${chips}${warn}<div class="sum"><div><b>${mins(j.duration)}</b><small>${km(j.distance)} · arrive ${eta(j.duration)}</small>${ferry ? '<small class="warn">includes a ferry</small>' : ''}</div>${navigator.geolocation ? `<button class="go" data-a="start">${I.up(0, 18)}Start</button>` : ''}</div><ol class="steps">${j.steps.map((s, i) => `<li data-i="${i}" tabindex="0" role="button"><span class="si">${icon(s, 20)}</span><span class="st">${esc(s.text)}</span><small>${s.distance ? km(s.distance) : ''}</small></li>`).join('')}</ol>${j.stepsCut ? `<div class="note">The last ${j.stepsCut} steps are not listed; the line shows the whole route.</div>` : ''}<div class="note">Reports come from people using this map and nobody checks them: treat them as hints. A road with no report may still be closed.</div>`);
  }

  // "Report a problem here": the four kinds, then POST to /api/reports.
  function renderReport(p) {
    panel.innerHTML = `<div class="dir"><button class="back" data-a="back-place">${I.back}${esc(p.name)}</button><h2 class="rh">Report a problem here</h2><div class="kinds">${Object.entries(KIND).map(([k, t]) => `<button data-report="${k}">${t}</button>`).join('')}</div><div class="note" style="padding:8px 0">Others see it on their route for a few hours. Only report what you see.</div></div>`;
    panel.hidden = false;
  }
  async function sendReport(kind, at) {
    try {
      const r = await fetch('/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, lat: at.lat, lon: at.lon }) });
      toast(r.ok ? 'Thanks, reported' : r.status === 429 ? 'Too many reports, try later' : 'Could not send the report');
      if (r.ok) await loadReports();
    } catch {
      toast('Could not send the report');
    }
  }

  // Tap a step: show where that turn is.
  function showStep(i) {
    const s = routeData?.steps?.[i];
    if (!s || !Number.isFinite(s.lon) || !Number.isFinite(s.lat)) return;
    stepDot.setLngLat([s.lon, s.lat]).addTo(map);
    map.flyTo({ center: [s.lon, s.lat], zoom: 17, essential: true, offset: window.innerWidth > 640 ? [210, 0] : [0, -window.innerHeight * 0.2] });
    panel.querySelectorAll('li.on').forEach((x) => x.classList.remove('on'));
    panel.querySelector(`li[data-i="${i}"]`)?.classList.add('on');
  }

  // ---- navigating: follow the position, name the next turn, say it aloud, re-route when you leave the line ----
  const puck = new maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'puck' }) });
  let nav = null; // { route, prep, watch, wake, spoken, off, last, muted, done, rerouting }
  const bearing = (a, b) => {
    const r = (d) => (d * Math.PI) / 180;
    const y = Math.sin(r(b[0] - a[0])) * Math.cos(r(b[1]));
    const x = Math.cos(r(a[1])) * Math.sin(r(b[1])) - Math.sin(r(a[1])) * Math.cos(r(b[1])) * Math.cos(r(b[0] - a[0]));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };
  const say = (t) => {
    if (!nav || nav.muted || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(t));
  };
  const nowDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} kilometres` : `${Math.max(10, Math.round(m / 10) * 10)} metres`);

  function startNav() {
    if (!routeData || !navigator.geolocation || nav) return;
    pickingStart = false;
    nav = { route: routeData, prep: FliskNav.prepare(routeData), spoken: -1, off: 0, last: null, muted: false, done: false, rerouting: false, at: 0, hits: FliskNav.onRoute(routeData, reports), told: new Set(), alert: null, reporting: false };
    nav.timer = setInterval(async () => {
      await loadReports(); // other drivers keep reporting while you drive
      if (nav) nav.hits = FliskNav.onRoute(nav.route, reports);
    }, 120000);
    $('#app').classList.add('navigating');
    nav.watch = navigator.geolocation.watchPosition(onFix, () => toast('Waiting for your location…'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
    navigator.wakeLock?.request('screen').then((w) => nav && (nav.wake = w)).catch(() => {});
    paintNav();
    if (me) onFix({ coords: { longitude: me[0], latitude: me[1], accuracy: 10, heading: null } });
  }

  function endNav() {
    if (!nav) return;
    navigator.geolocation.clearWatch(nav.watch);
    clearInterval(nav.timer);
    nav.wake?.release?.().catch(() => {});
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    nav = null;
    puck.remove();
    $('#app').classList.remove('navigating');
    $('#nav')?.remove();
    map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
  }

  function paintNav() {
    if (!nav) return;
    let el = $('#nav');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nav';
      $('#app').appendChild(el);
    }
    const r = nav.route;
    const up = FliskNav.upcoming(nav.prep, nav.at);
    const s = r.steps[up.index];
    const rem = FliskNav.remaining(r, nav.at);
    el.innerHTML = nav.done
      ? `<div class="top"><span class="big">${I.pin}</span><div><b>You have arrived</b><small>${esc(current?.name || '')}</small></div></div><div class="bot"><button class="end-nav" data-n="end">Done</button></div>`
      : nav.reporting
        ? `<div class="bot rep"><b>Report here:</b>${Object.entries(KIND).map(([k, t]) => `<button data-n="rk:${k}">${t}</button>`).join('')}<button class="ib" data-n="report" aria-label="Cancel">${I.x}</button></div>`
        : `<div class="top"><span class="big">${icon(s, 40)}</span><div><b>${up.index === r.steps.length - 1 ? 'Arrive in' : 'In'} ${km(up.distance)}</b><span class="what">${esc(s.text)}</span>${nav.alert ? `<span class="navwarn">⚠ ${KIND[nav.alert.kind]} ${nav.alert.dist < 60 ? 'right here' : `in ${km(nav.alert.dist)}`}, reported ${ago(nav.alert.at)}</span>` : ''}</div></div><div class="bot"><div><b>${mins(rem.duration)}</b><small>${km(rem.distance)} · arrive ${eta(rem.duration)}</small></div><button class="ib" data-n="report" aria-label="Report a problem here" title="Report a problem here">${svg('<path d="M12 3 2 21h20zM12 10v5M12 18v.5"/>')}</button><button class="ib" data-n="mute" aria-label="${nav.muted ? 'Unmute voice' : 'Mute voice'}" title="${nav.muted ? 'Unmute voice' : 'Mute voice'}">${nav.muted ? svg('<path d="M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/>') : svg('<path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>')}</button><button class="end-nav" data-n="end">End</button></div>`;
  }

  async function reroute(pos) {
    if (!nav || nav.rerouting || Date.now() - (nav.lastReroute || 0) < 8000) return;
    nav.rerouting = true;
    nav.lastReroute = Date.now();
    toast('Rerouting…');
    say('Rerouting');
    try {
      const j = await getRoute({ lon: pos[0], lat: pos[1] }, current);
      if (!nav || j.error) return;
      from = { name: 'Your location', lon: pos[0], lat: pos[1] };
      const pick = [j, ...(j.alts || [])].find((x) => !FliskNav.onRoute(x, reports).length) || j; // a way that avoids what others reported
      drawRoute(pick);
      nav.route = pick;
      nav.hits = FliskNav.onRoute(pick, reports);
      nav.alert = null;
      nav.told = new Set();
      nav.prep = FliskNav.prepare(pick);
      nav.spoken = -1;
      nav.off = 0;
      nav.at = 0;
      paintNav();
    } catch {
    } finally {
      if (nav) nav.rerouting = false;
    }
  }

  function onFix(p) {
    if (!nav || nav.done) return;
    const pos = [p.coords.longitude, p.coords.latitude];
    me = pos;
    const here = FliskNav.locate(nav.prep, pos);
    const slack = Math.max(40, Math.min(p.coords.accuracy || 0, 150) + 30);
    nav.off = here.off > slack ? nav.off + 1 : 0;
    if (nav.off >= 2) return void reroute(pos);
    if (nav.off === 0) nav.at = Math.max(nav.at, here.along); // progress only moves forward: a step back is GPS jitter
    const up = FliskNav.upcoming(nav.prep, nav.at);
    const rem = FliskNav.remaining(nav.route, nav.at);
    if (rem.distance < 25) {
      nav.done = true;
      say('You have arrived');
      navigator.geolocation.clearWatch(nav.watch);
    } else if (nav.spoken !== up.index && (up.distance <= 250 || nav.spoken < 0)) {
      nav.spoken = up.index;
      say(`${up.distance > 30 ? `In ${nowDist(up.distance)}, ` : ''}${nav.route.steps[up.index].text}`);
    }
    const ahead = nav.hits.find((h) => h.along > nav.at - 20 && h.along - nav.at < 2500);
    nav.alert = ahead ? { ...ahead, dist: Math.max(0, Math.round(ahead.along - nav.at)) } : null;
    if (ahead && nav.alert.dist <= 1000 && !nav.told.has(ahead.id)) {
      nav.told.add(ahead.id);
      say(`${KIND[ahead.kind]} reported ahead in ${nowDist(Math.max(50, nav.alert.dist))}`);
    }
    let head = Number.isFinite(p.coords.heading) ? p.coords.heading : null;
    if (head == null && nav.last && FliskNav.haversine(nav.last, pos) > 5) head = bearing(nav.last, pos);
    if (!nav.last || FliskNav.haversine(nav.last, pos) > 5) nav.last = pos;
    puck.setLngLat(pos).addTo(map);
    map.easeTo({ center: pos, zoom: 17, pitch: 50, bearing: head ?? map.getBearing(), duration: 900, offset: [0, window.innerHeight * 0.18], essential: true });
    paintNav();
  }

  document.addEventListener('click', async (e) => {
    const n = e.target.closest('#nav [data-n]')?.dataset.n;
    if (n === 'end') {
      endNav();
      if (current && inDir) void directions();
    }
    if (n === 'report' && nav) {
      nav.reporting = !nav.reporting;
      paintNav();
    }
    if (n?.startsWith('rk:') && nav && me) {
      nav.reporting = false;
      paintNav();
      await sendReport(n.slice(3), { lon: me[0], lat: me[1] });
      if (nav) nav.hits = FliskNav.onRoute(nav.route, reports);
    }
    if (n === 'mute' && nav) {
      nav.muted = !nav.muted;
      if (nav.muted && 'speechSynthesis' in window) speechSynthesis.cancel();
      paintNav();
    }
  });

  map.on('load', () => {
    map.addSource(ROUTE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'route-casing', type: 'line', source: ROUTE, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1967d2', 'line-width': 9 } });
    map.addLayer({ id: 'route-line', type: 'line', source: ROUTE, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#4285f4', 'line-width': 6 } });
    openFromUrl();
  });

  panel.addEventListener('keydown', (e) => {
    const li = e.target.closest?.('li[data-i]');
    if (li && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      showStep(+li.dataset.i);
    }
  });
  panel.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-mode]');
    if (m) {
      mode = m.dataset.mode;
      return directions();
    }
    const alt = e.target.closest('[data-alt]');
    if (alt && routes[+alt.dataset.alt]) return showRoute(+alt.dataset.alt, true);
    const rp = e.target.closest('[data-report]');
    if (rp && current) {
      await sendReport(rp.dataset.report, current);
      renderPlace(current);
      return loadDetails(current);
    }
    const li = e.target.closest('li[data-i]');
    if (li) return showStep(+li.dataset.i);
    const d = e.target.closest('.desc');
    if (d && !e.target.closest('a')) return d.classList.toggle('open');
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') close();
    if (a === 'dir') {
      pickingStart = true;
      directions();
    }
    if (a === 'start') startNav();
    if (a === 'report' && current) renderReport(current);
    if (a === 'back-place' && current) {
      renderPlace(current);
      loadDetails(current);
    }
    if (a === 'swap' && from && current) {
      const was = current;
      current = clean({ name: from.name, lat: from.lat, lon: from.lon });
      from = { name: was.name, lon: was.lon, lat: was.lat };
      marker.setLngLat([current.lon, current.lat]);
      keepInUrl(current);
      void directions();
    }
    if (a === 'back') {
      pickingStart = false;
      inDir = false;
      endNav();
      clearRoute();
      keepInUrl(current);
      renderPlace(current);
      loadDetails(current);
    }
    if (a === 'me') {
      if (me) {
        from = { name: 'Your location', lon: me[0], lat: me[1] };
        directions();
      } else {
        geo.trigger();
        geo.once('geolocate', () => directions());
      }
    }
    if (a === 'copy' && current) {
      await navigator.clipboard?.writeText(`${fmt(current.lat)}, ${fmt(current.lon)}`).catch(() => {});
      toast('Coordinates copied');
    }
    if (a === 'share' && current) {
      const url = placeLink(current);
      if (navigator.share) navigator.share({ title: current.name, url }).catch(() => {});
      else {
        await navigator.clipboard?.writeText(url).catch(() => {});
        toast('Link copied');
      }
    }
  });
  // ---- satellite ----
  let sat = false;
  $('#layer').addEventListener('click', () => {
    sat = !sat;
    if (sat && !map.getSource('sat')) {
      map.addSource('sat', { type: 'raster', tiles: [SAT], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
      const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      map.addLayer({ id: 'sat', type: 'raster', source: 'sat' }, firstSymbol);
    }
    if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', sat ? 'visible' : 'none');
    $('#layer .thumb').className = `thumb ${sat ? 'std' : 'sat'}`;
    $('#layer .lbl').textContent = sat ? 'Map' : 'Satellite';
    $('#layer').setAttribute('aria-label', sat ? 'Switch to map' : 'Switch to satellite');
  });

  // For public/dayout.js: open a place card, close it, and where "here" is (the user's position, else the map's centre).
  window.FliskMaps = {
    map,
    panel,
    select: (p) => select(clean(p), { fly: true }),
    close,
    here: () => (me ? { lat: me[1], lon: me[0], mine: true } : { lat: map.getCenter().lat, lon: map.getCenter().lng, mine: false }),
    locate: () => new Promise((ok) => (me ? ok(true) : (geo.once('geolocate', () => ok(true)), geo.once('error', () => ok(false)), geo.trigger()))),
  };

  // ---- links: ?place=lat,lon&name=&address= opens a place ----
  function openFromUrl() {
    const u = new URLSearchParams(location.search);
    const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(u.get('place') || '');
    if (!m) return;
    const lat = +m[1];
    const lon = +m[2];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const name = u.get('name');
    const f = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(u.get('from') || '');
    const hasRoute = f && Math.abs(+f[1]) <= 180 && Math.abs(+f[2]) <= 90;
    // Fly when the link has no view, or when its view does not show the place (a reload during the fly-to).
    const inView = hadView && map.getBounds().contains([lon, lat]);
    void select(clean({ name: name || 'Dropped pin', address: u.get('address') || '', kind: u.get('kind') || '', osm: u.get('osm') || '', lat, lon }), { fly: !inView && !hasRoute, lookup: !name });
    if (hasRoute) {
      from = { name: (u.get('fname') || 'Start').slice(0, 120), lon: +f[1], lat: +f[2] };
      if (['car', 'bike', 'foot'].includes(u.get('mode'))) mode = u.get('mode');
      void directions();
    }
  }
})();
