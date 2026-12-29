import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.js';
import { PriorityWeb } from './priority.js';

const hash = (s) => createHash('sha256').update(s).digest();

export function createApi(priority, token) {
  if (!token || token.length < 24) throw new Error('API_TOKEN must have at least 24 characters');
  const expected = hash(`Bearer ${token}`);
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    try {
      if (!timingSafeEqual(hash(req.headers.authorization ?? ''), expected)) return send(401, { error: 'Unauthorized' });
      if (req.method !== 'GET') return send(405, { error: 'Read-only API' });
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/forms') return send(200, { forms: priority.listForms() });
      const match = url.pathname.match(/^\/forms\/([^/]+)$/);
      if (!match) return send(404, { error: 'Not found' });
      let form;
      try {
        form = decodeURIComponent(match[1]);
      } catch {
        return send(400, { error: 'Bad form name' });
      }
      return send(200, await priority.readForm(form, Number(url.searchParams.get('limit') ?? 100)));
    } catch (e) {
      if (!e.status) console.error(e);
      return send(e.status ?? 502, { error: e.status ? e.message : 'Reading from Priority failed; see the server log' });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const priority = new PriorityWeb(loadConfig());
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT) || 8080;
  createApi(priority, process.env.API_TOKEN).listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await priority.close(); process.exit(0); });
}
