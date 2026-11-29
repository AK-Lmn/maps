// Where the map's visitors are, by country and by state or province, so the nightly places run
// (.github/workflows/places.yml) builds their regions first. Only Cloudflare's country and region codes are counted:
// no address, no IP, nothing per person. GET /api/visits lists the counts.

const MAX_KEYS = 3000;
const BOT = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|headless/i;

// The keys a page view counts toward: "NL" and "NL-NB" (country, and country-region when Cloudflare knows it).
export function visitKeys(request) {
  const cf = request.cf || {};
  const cc = String(cf.country || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc) || cc === 'XX' || cc === 'T1' || BOT.test(request.headers.get('user-agent') || '')) return [];
  const rc = String(cf.regionCode || '').toUpperCase();
  return /^[A-Z0-9]{1,3}$/.test(rc) ? [cc, `${cc}-${rc}`] : [cc];
}

// Each key once per 10 minutes per Worker instance: enough to rank countries, few writes.
const seen = new Map();
export function fresh(keys, now = Date.now()) {
  return keys.filter((k) => {
    if (now - (seen.get(k) || 0) < 10 * 60e3) return false;
    seen.set(k, now);
    return true;
  });
}

export class Visits {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const all = (await this.storage.get('visits')) || {};
    if (url.pathname === '/list') return Response.json(all);
    if (url.pathname === '/add' && request.method === 'POST') {
      const keys = (await request.json())?.keys;
      const day = new Date().toISOString().slice(0, 10);
      for (const k of Array.isArray(keys) ? keys.slice(0, 2) : []) {
        if (!/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(k)) continue;
        if (!all[k] && Object.keys(all).length >= MAX_KEYS) continue;
        all[k] = { n: (all[k]?.n || 0) + 1, last: day };
      }
      await this.storage.put('visits', all);
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }
}

export function visitsFor(env) {
  if (!env?.VISITS) return null;
  const stub = () => env.VISITS.get(env.VISITS.idFromName('all'));
  return {
    list: async () => (await stub().fetch('https://visits/list')).json(),
    add: async (keys) => void (await stub().fetch('https://visits/add', { method: 'POST', body: JSON.stringify({ keys }) })),
  };
}
