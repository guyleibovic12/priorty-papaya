import { readFileSync } from 'node:fs';

/** BROWSER_PATH wins; otherwise Edge on Windows, where it is built in, or Chrome. */
export function browserOptions(env = process.env) {
  if (env.BROWSER_PATH) return { executablePath: env.BROWSER_PATH };
  return { channel: process.platform === 'win32' ? 'msedge' : 'chrome' };
}

export function loadConfig(env = process.env) {
  for (const k of ['PRIORITY_URL', 'PRIORITY_USER', 'PRIORITY_PASSWORD', 'PRIORITY_FORMS']) {
    if (!env[k]) throw new Error(`Missing setting: ${k}`);
  }
  const url = new URL(env.PRIORITY_URL);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('PRIORITY_URL must use https');
  }
  return {
    url: url.href,
    user: env.PRIORITY_USER,
    password: env.PRIORITY_PASSWORD,
    company: env.PRIORITY_COMPANY?.trim() || undefined,
    language: env.PRIORITY_LANGUAGE?.trim() || 'עברית',
    forms: env.PRIORITY_FORMS.split(',').map((s) => s.trim()).filter(Boolean),
    headless: env.HEADLESS !== 'false',
    browser: browserOptions(env),
    timeout: Number(env.TIMEOUT_MS) || 30000,
    selectors: JSON.parse(readFileSync(new URL('../selectors.json', import.meta.url), 'utf8')),
  };
}
