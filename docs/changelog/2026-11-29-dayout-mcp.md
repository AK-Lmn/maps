# Changelog: day out over MCP and HTTP

## dayout-mcp: Day out ideas for agents and chat.flisk.si

**What:** the Day out ideas from the map panel are now available outside the page:
- `plan_day_out`, a fourth tool on the read-only MCP server at `https://maps.flisk.si/mcp`;
- `GET /api/dayout` for code (chat.flisk.si's Day out card uses it).

Both take a place (name or `lat,lon`), a date, the group (adults, children's ages), a radius and interests. They answer with the places that fit, the forecast, and the places left out with the reason.

**Why:** people ask chat and agents "where can we go with the kids on Saturday", and the map already had the answer: real OpenStreetMap places (built nightly per region), hand-checked facts, the forecast, opening days and seasons. The service is described for other Flisk products in `docs/capabilities.json`, copied to `flisk-sh/connectors` as `connectors/maps.json` and synced into `flisk-sh/chat`.

**How to use:**

```bash
curl 'https://maps.flisk.si/api/dayout?near=Breda&date=2026-12-05&kids=3,7&want=swimming,playground'
claude mcp add --transport http flisk-maps https://maps.flisk.si/mcp   # then ask for "a day out near Breda"
```

**Operational notes:**
- Migration: none. `wrangler.toml` adds `binding = "ASSETS"` to `[assets]` so the Worker reads the Netherlands place files.
- Deploy maps.flisk.si (`wrangler deploy`) before chat.flisk.si, whose `MAPS` service binding calls `/api/dayout`.
- Rollback: redeploy the previous Worker version; nothing is stored.

**Delivered:** the same picks as the page for the same input. Indoor places come first in rain; places for older children, places closed that day and out-of-season places (an outdoor pool in December) are left out, with the reason. Only places of the kinds asked for appear under "left out". Where the nightly run has not reached a region yet, the answer says so.
