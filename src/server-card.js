// The MCP Server Card, so a client or scanner can find the /mcp server from this host's /.well-known.
// The name, version and tools are read from src/mcp.js and src/mcp-tools.js, so the card cannot list a tool the server does not have.
import { SERVER_VERSION } from './mcp.js';
import { product } from './mcp-tools.js';

// Both paths are in use for the card: byte-identical answers.
export const SERVER_CARD_PATHS = ['/.well-known/mcp-server-card.json', '/.well-known/mcp/server-card.json'];

export function serverCard(origin) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'si.flisk/maps',
    title: 'Flisk Maps',
    description: 'Free, read-only maps: directions, place lookup, map links and day-out plans. No key needed.',
    version: SERVER_VERSION,
    websiteUrl: `${origin}/`,
    remotes: [{ type: 'streamable-http', url: `${origin}/mcp` }],
    tools: product.tools.map(({ name, description, annotations }) => ({ name, description, annotations })),
  };
}

export const serverCardJson = (origin) => `${JSON.stringify(serverCard(origin), null, 2)}\n`;
