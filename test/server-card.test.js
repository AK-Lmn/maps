import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { product } from '../src/mcp-tools.js';
import { SERVER_CARD_PATHS } from '../src/server-card.js';

const get = (path, method = 'GET', env = { PUBLIC_ORIGIN: 'https://maps.flisk.si' }) => handle(new Request(`https://maps.flisk.si${path}`, { method }), env, {});

test('both well-known paths answer the same JSON', async () => {
  const [a, b] = await Promise.all(SERVER_CARD_PATHS.map((p) => get(p)));
  expect(a.status).toBe(200);
  expect(a.headers.get('content-type')).toMatch(/^application\/json/);
  expect(await a.text()).toBe(await b.text());
});

test('the card points at /mcp with no key and a short description', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.name).toBe('si.flisk/maps');
  expect(card.description.length).toBeLessThanOrEqual(100);
  expect(card.remotes).toEqual([{ type: 'streamable-http', url: 'https://maps.flisk.si/mcp' }]);
});

test('the card lists exactly the tools the server registers, with their annotations', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.tools.map((t) => t.name)).toEqual(product.tools.map((t) => t.name));
  for (const t of card.tools) expect(t.annotations).toEqual(product.tools.find((x) => x.name === t.name).annotations);
});

test('the card version is the one initialize reports, HEAD works, PUBLIC_ORIGIN sets the host', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  const init = await handle(new Request('https://maps.flisk.si/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }) }), {}, {});
  expect((await init.json()).result.serverInfo.version).toBe(card.version);
  expect((await get('/.well-known/mcp-server-card.json', 'HEAD')).status).toBe(200);
  const other = await (await get('/.well-known/mcp-server-card.json', 'GET', { PUBLIC_ORIGIN: 'https://maps.example.test' })).json();
  expect(other.remotes[0].url).toBe('https://maps.example.test/mcp');
});
