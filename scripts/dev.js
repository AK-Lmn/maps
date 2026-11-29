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
    if (/^\/[\w.-]+\.(js|css|png|ico)$/.test(path) || /^\/places\/[a-z]+\/[\w.-]+\.json$/.test(path)) {
      const f = Bun.file(new URL(`.${path}`, pub));
      if (await f.exists()) return new Response(f);
    }
    return handle(req, env, { cache: null, reports });
  },
});
console.log(`maps on http://localhost:${port}`);
