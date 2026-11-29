#!/usr/bin/env node
// Writes docs/brief.json: one measured number per brief question (what, who, why, how, where, when).
//   node bench/brief.mjs
// Read from the live site (https://maps.flisk.si), this repo's tests and bench/north-star.json. Nothing is typed in.
// The map has no Flisk Analytics site; its own counter (/api/visits, page views per country, no IPs) is the source for use.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const day = new Date().toISOString().slice(0, 10);
const get = async (u, init) => { const r = await fetch(u, { headers: { "user-agent": "flisk-maps-bench" }, ...init }); if (!r.ok) throw new Error(`${u} answered ${r.status}`); return r.json(); };
const ns = JSON.parse(readFileSync(join(root, "bench/north-star.json"), "utf8"));
const mcp = await get("https://maps.flisk.si/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
const visits = (await get("https://maps.flisk.si/api/visits")).visits;
const countries = Object.entries(visits).filter(([k]) => /^[A-Z]{2}$/.test(k)); // "NL" is a country, "NL-NB" a province of it
const dayout = await get(`https://maps.flisk.si/api/dayout?near=Breda&date=${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}&kids=3,7`);
const tests = readdirSync(join(root, "test")).filter((f) => f.endsWith(".test.js"))
  .reduce((n, f) => n + (readFileSync(join(root, "test", f), "utf8").match(/^\s*(?:test|it)\(/gm) ?? []).length, 0);

const out = {
  what: { value: mcp.result.tools.length, unit: "MCP tools", source: "https://maps.flisk.si/mcp" },
  who: { value: countries.reduce((n, [, v]) => n + v.n, 0), unit: "page views counted by the Worker", source: "https://maps.flisk.si/api/visits" },
  why: { value: dayout.count, unit: "places for a day out within 25 km of Breda", source: "https://maps.flisk.si/api/dayout?near=Breda&kids=3,7" },
  how: { value: tests, unit: "tests", source: "bench/brief.mjs" },
  where: { value: countries.length, unit: "countries with a visit", source: "https://maps.flisk.si/api/visits" },
  when: { value: ns.value, unit: "s to a day out answer", source: "bench/north-star.json" },
};
for (const k of Object.keys(out)) out[k].measuredAt = day;
writeFileSync(join(root, "docs/brief.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
