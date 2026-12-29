// Opens a visible browser for a person to sign in and open one form, then saves
// the page's structure, without field values or grid contents, to discovery.json.
import { createInterface } from 'node:readline/promises';
import { chromium } from 'playwright-core';
import { browserOptions } from '../src/config.js';
import { saveReport, snapshot } from '../src/snapshot.js';

if (!process.env.PRIORITY_URL) throw new Error('Missing setting: PRIORITY_URL');
const browser = await chromium.launch({ headless: false, ...browserOptions() });
const page = await browser.newPage();
await page.goto(process.env.PRIORITY_URL);
const rl = createInterface({ input: process.stdin, output: process.stdout });

const out = {};
for (const [name, prompt] of [
  ['login', 'Wait for the login screen, then press Enter '],
  ['language', 'Sign in, stop at the language choice, then press Enter '],
  ['startCompany', 'Choose the language, stop at the company choice, then press Enter '],
  ['home', 'Choose the company, wait for the home screen, then press Enter '],
  ['search', 'Type a form name in the menu search, leave the results open, then press Enter '],
  ['form', 'Open that form so its rows show, then press Enter '],
]) {
  await rl.question(prompt);
  out[name] = await snapshot(page, { company: process.env.PRIORITY_COMPANY, language: process.env.PRIORITY_LANGUAGE || 'עברית', form: process.env.PRIORITY_FORMS?.split(',')[0].trim() });
}
const copied = saveReport('discovery.json', out);
console.log('Saved discovery.json and discovery.txt. Look through them before you share them.');
if (copied) console.log('The summary is on your clipboard: go to the Claude chat, press Ctrl+V and send.');
rl.close();
await browser.close();
