// Local run without wrangler (wrangler dev cannot forward requests under Bun): bun scripts/dev.js
import { handle } from '../src/index.js';
const port = Number(process.env.PORT || 8797);
const env = { PUBLIC_ORIGIN: `http://localhost:${port}`, SEARCH_ORIGIN: process.env.SEARCH_ORIGIN || 'http://localhost:8798', CHAT_ORIGIN: 'https://chat.flisk.si' };
import { ReportBook } from '../src/reports.js';
const mem = new Map();
const reports = new ReportBook({ get: async (k) => mem.get(k), put: async (k, v) => void mem.set(k, v) });
const pub = new URL('../public/', import.meta.url);
Bun.serve({
  port,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (/^\/[\w.-]+\.(js|css|png|ico)$/.test(path) || /^\/places\/[a-z]{2,}\/[\w.-]+\.json$/.test(path)) {
      const f = Bun.file(new URL(`.${path}`, pub));
      if (await f.exists()) return new Response(f);
    }
    // PLACES_DIR=<a places-world.js output> serves /places/w/ from disk instead of the places branch.
    if (process.env.PLACES_DIR && /^\/places\/w\/[\w./-]+\.json$/.test(path) && !path.includes('..')) {
      const f = Bun.file(`${process.env.PLACES_DIR}/${path.slice(10)}`);
      return (await f.exists()) ? new Response(f, { headers: { 'content-type': 'application/json' } }) : new Response('{}', { status: 404 });
    }
    const assets = async (p) => {
      const f = Bun.file(new URL(`.${p}`, pub));
      return (await f.exists()) ? new Response(f) : new Response('no', { status: 404 });
    };
    return handle(req, env, { cache: null, reports, assets });
  },
});
console.log(`maps on http://localhost:${port}`);
