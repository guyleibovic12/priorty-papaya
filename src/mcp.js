import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadConfig } from './config.js';
import { MAX_ROWS, PriorityWeb } from './priority.js';

const priority = new PriorityWeb(loadConfig());
const server = new McpServer({ name: 'priority-web-bridge', version: '0.1.0' });
const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const annotations = { readOnlyHint: true };

server.registerTool('list_forms', { description: 'List the Priority ERP forms that can be read.', annotations },
  async () => json({ forms: priority.listForms() }));

server.registerTool('read_form', {
  description: 'Read rows of one Priority ERP form. If "complete" is false, the form holds or may hold more rows: do not present totals as final.',
  inputSchema: { form: z.string(), limit: z.number().int().min(1).max(MAX_ROWS).default(100) },
  annotations,
}, async ({ form, limit }) => json(await priority.readForm(form, limit)));

await server.connect(new StdioServerTransport());
process.stdin.on('close', async () => { await priority.close(); process.exit(0); });
