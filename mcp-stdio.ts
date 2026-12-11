#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createChromaSpecMcpServer } from './src/mcp/serverFactory.ts';

async function main() {
  const server = createChromaSpecMcpServer({
    baseUrl: process.env.CHROMASPEC_URL || process.env.APP_URL || 'http://localhost:3000',
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[chroma-spec-mcp-stdio] Fatal error:', err);
  process.exit(1);
});
