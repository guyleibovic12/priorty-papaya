// Asks for the Priority user, writes .env, tests the connection and, if it
// works, adds the MCP server to Claude Desktop.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { loadConfig } from '../src/config.js';
import { PriorityWeb } from '../src/priority.js';
import { dialogSummary, saveReport, snapshot } from '../src/snapshot.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

export function envText(values) {
  return Object.entries(values).map(([key, value]) => {
    const quote = ["'", '`', '"'].find((q) => !value.includes(q) && !(q === '"' && value.includes('\\')));
    const line = `${key}=${quote}${value}${quote}\n`;
    if (!quote || parseEnv(line)[key] !== value) throw new Error(`${key} has characters that .env cannot hold`);
    return line;
  }).join('');
}

/** Adds this server to a Claude Desktop config file and keeps everything else. */
export function addToClaude(file, entry) {
  let config = {};
  if (existsSync(file)) {
    config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    copyFileSync(file, `${file}.priority-backup`);
  }
  config.mcpServers = { ...config.mcpServers, priority: entry };
  writeFileSync(file, JSON.stringify(config, null, 2));
}

async function ask(prompt, { hidden = false } = {}) {
  let mute = false;
  const output = new Writable({ write(chunk, _enc, done) { if (!mute) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  rl.on('SIGINT', () => process.exit(130));
  const answer = rl.question(prompt);
  mute = hidden;
  const text = await answer;
  rl.close();
  if (hidden) process.stdout.write('\n');
  return text;
}

async function main() {
  const { values: args } = parseArgs({ options: { url: { type: 'string' }, company: { type: 'string' } } });
  const envFile = join(root, '.env');
  const old = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const url = args.url || old.PRIORITY_URL || (await ask('Priority web address: ')).trim();
  if (url.includes('YOUR-PRIORITY-ADDRESS')) throw new Error('Put your real Priority address in the -Url part of the line.');
  const user = (await ask(old.PRIORITY_USER ? `Username [${old.PRIORITY_USER}]: ` : 'Username: ')).trim() || old.PRIORITY_USER;
  const password = (await ask(old.PRIORITY_PASSWORD ? 'Password [Enter keeps the saved one]: ' : 'Password: ', { hidden: true })) || old.PRIORITY_PASSWORD;
  if (!user || !password) throw new Error('Username and password are required.');
  if (/[\u0590-\u05FF]/.test(password)) {
    console.warn('Note: the password contains Hebrew letters. If that is not intended, press Ctrl+C, switch the keyboard to English and run again.');
    await ask('Press Enter to continue: ');
  }
  const env = {
    PRIORITY_FORMS: 'לקוחות,הזמנות לקוח',
    API_TOKEN: randomBytes(32).toString('hex'),
    ...old,
    ...(args.company ? { PRIORITY_COMPANY: args.company } : {}),
    PRIORITY_URL: url, PRIORITY_USER: user, PRIORITY_PASSWORD: password,
  };
  const config = loadConfig({ ...process.env, ...env });
  writeFileSync(envFile, envText(env), { mode: 0o600 });

  const version = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim();
  console.log(`Version: ${version || 'unknown'}`);
  console.log('Testing the connection. This can take a minute...');
  const report = join(root, 'discovery.json');
  rmSync(report, { force: true });
  let copied = false;
  const known = { company: config.company, form: config.forms[0], language: config.language };
  const screens = {};
  const record = async (name, page) => { screens[name] = await snapshot(page, known, name === 'form').catch(() => []); };
  const priority = new PriorityWeb(config, {
    onStep: record,
    onStuck: async (page) => {
      await record('stuck', page);
      copied = saveReport(report, screens);
    },
  });
  try {
    await priority.readForm(config.forms[0], 1);
  } catch (e) {
    console.error(`\nInstalled, but the connection test did not pass:\n${e.message}\n`);
    if (e.choices?.length) {
      console.error(`Texts in the company dialog:\n  ${e.choices.join('\n  ')}\n`);
      console.error(`Structure of the dialog:\n${dialogSummary(screens.stuck ?? [])}\n`);
      console.error("If your company is there under another name, put that name in .env as PRIORITY_COMPANY='...' and run this again.\n");
    }
    if (copied) console.error('The screen structure (no data) is on your clipboard. Go to the Claude chat, press Ctrl+V and send.');
    else if (existsSync(report)) console.error(`Send this file to Claude (screen structure only, no data): ${report}`);
    process.exitCode = 2;
    return;
  } finally {
    await priority.close();
  }
  console.log('Connected to Priority.');

  const entry = { command: process.execPath, args: [`--env-file=${envFile}`, join(root, 'src', 'mcp.js')] };
  const claudeDir = process.platform === 'win32'
    ? join(process.env.APPDATA ?? '', 'Claude')
    : join(homedir(), 'Library', 'Application Support', 'Claude');
  if (existsSync(claudeDir)) {
    addToClaude(join(claudeDir, 'claude_desktop_config.json'), entry);
    console.log('Added to Claude Desktop. Quit it fully and open it again.');
  } else {
    console.log(`Claude Desktop was not found. MCP settings for another client:\n${JSON.stringify({ mcpServers: { priority: entry } }, null, 2)}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
