// Opens a visible browser for a person to sign in and open one form, then saves
// the page's structure, without field values or grid contents, to discovery.json.
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { chromium } from 'playwright-core';

if (!process.env.PRIORITY_URL) throw new Error('Missing setting: PRIORITY_URL');
const browser = await chromium.launch({ headless: false, executablePath: process.env.BROWSER_PATH || undefined });
const page = await browser.newPage();
await page.goto(process.env.PRIORITY_URL);
const rl = createInterface({ input: process.stdin, output: process.stdout });

const snapshot = async () => Promise.all(page.context().pages().flatMap((p) => p.frames()).map((f) => f.evaluate(() =>
  [...document.querySelectorAll('input,button,table,th,iframe,h1,h2,[role]')].slice(0, 1500).map((el) => ({
    tag: el.tagName.toLowerCase(),
    id: el.id || undefined,
    class: el.getAttribute('class') || undefined,
    type: el.getAttribute('type') || undefined,
    role: el.getAttribute('role') || undefined,
    rowIndex: el.getAttribute('aria-rowindex') || undefined,
    visible: el.getClientRects().length > 0,
    parent: el.parentElement ? `${el.parentElement.tagName.toLowerCase()}.${el.parentElement.getAttribute('class') ?? ''}` : undefined,
  })))));

const out = {};
for (const [name, prompt] of [
  ['login', 'Wait for the login screen, then press Enter '],
  ['home', 'Sign in, wait for the home screen, then press Enter '],
  ['search', 'Type a form name in the menu search, leave the results open, then press Enter '],
  ['form', 'Open that form so its rows show, then press Enter '],
]) {
  await rl.question(prompt);
  out[name] = await snapshot();
}
writeFileSync('discovery.json', JSON.stringify(out, null, 1));
console.log('Saved discovery.json. Look through it before you share it.');
rl.close();
await browser.close();
