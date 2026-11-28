# AGENTS.md

maps.flisk.si: a Cloudflare Worker (`src/index.js`) plus `public/app.js` and `public/app.css`. No database, no secrets, no dependencies.

- Check before you push: `bun test` and `bunx wrangler@4 deploy --dry-run --outdir dist-worker` (CI runs both).
- Run locally: `bun run dev` (port 8797), with search.flisk.si's `bun run dev` on 8798. `wrangler dev` does not work under Bun.
- `wrangler deploy` is the user's call. Never run it without asking.
- The search box is `SEARCH_ORIGIN/embed` in a frame. Messages from it are trusted only from `SEARCH_ORIGIN`; keep that check, and keep `frame-src` in the CSP to that one origin.
- MapLibre is pinned with SRI hashes in `src/index.js`. A version bump needs new hashes.
- Routes come from FOSSGIS OSRM (routing.openstreetmap.de), a free service: keep the cache in front of it.
