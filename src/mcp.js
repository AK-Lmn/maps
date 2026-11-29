// A small, read-only MCP server (JSON-RPC 2.0 over HTTP POST, no sessions, no storage), served at POST /mcp.
// The product (tools, prompts, instructions) lives in src/mcp-tools.js; `ctx` carries what the tools need
// (fetch, cache, origins and the route helpers from src/index.js), so tests can inject a fake network.
const PROTOCOL = '2025-03-26';
export const SERVER_VERSION = '1.0.0';
const CORS = { 'access-control-allow-origin': '*' };
const rpc = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...CORS, ...extra } });

export async function handleMcp(request, product, ctx = {}) {
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id', 'access-control-max-age': '86400' } });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed', hint: 'POST JSON-RPC 2.0 messages to /mcp' }, 405, { allow: 'POST, OPTIONS' });
  let msg;
  try {
    msg = await request.json();
  } catch {
    return json(fail(null, -32700, 'Parse error'), 400);
  }
  if (!msg || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json(fail(msg?.id ?? null, -32600, 'Invalid Request'), 400);
  const { id, method, params } = msg;
  if (id === undefined || id === null) return new Response(null, { status: 202, headers: CORS }); // a notification: no reply
  if (method === 'initialize')
    return json(rpc(id, { protocolVersion: PROTOCOL, capabilities: { tools: {}, prompts: {} }, serverInfo: { name: product.serverName, version: SERVER_VERSION }, instructions: product.instructions }));
  if (method === 'ping') return json(rpc(id, {}));
  if (method === 'tools/list') return json(rpc(id, { tools: product.tools.map(({ run, ...t }) => t) }));
  if (method === 'prompts/list') return json(rpc(id, { prompts: product.prompts.map(({ build, ...p }) => p) }));
  if (method === 'tools/call') {
    const tool = product.tools.find((t) => t.name === params?.name);
    if (!tool) return json(fail(id, -32602, `Unknown tool: ${params?.name}`));
    let result;
    try {
      result = await tool.run(params?.arguments && typeof params.arguments === 'object' ? params.arguments : {}, ctx);
    } catch {
      result = { isError: true, content: [{ type: 'text', text: 'Something went wrong while running this tool. Try again.' }] };
    }
    return json(rpc(id, result));
  }
  if (method === 'prompts/get') {
    const prompt = product.prompts.find((p) => p.name === params?.name);
    const args = params?.arguments ?? {};
    const missing = (prompt?.arguments ?? []).filter((a) => a.required && !(typeof args[a.name] === 'string' && args[a.name].trim()));
    if (!prompt || missing.length) return json(fail(id, -32602, `Unknown prompt or missing argument: ${params?.name}`));
    return json(rpc(id, prompt.build(args)));
  }
  return json(fail(id, -32601, `Method not found: ${method}`));
}
