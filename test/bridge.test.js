import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { loadConfig } from '../src/config.js';
import { PriorityWeb } from '../src/priority.js';
import { snapshot, summary } from '../src/snapshot.js';
import { createApi } from '../src/api.js';

// An invented stand-in. It does not reproduce Priority's real screens.
const login = '<form method=post><input name=u><input name=p type=password><button type=submit>In</button></form>';
const logins2 = {
  '/label': login.replace('<button type=submit>In</button>', '<button type=button onclick="this.form.submit()">כניסה</button>'),
  '/enter': login.replace('<button type=submit>In</button>', '<div>Go</div>').replace('type=password', 'type=password onkeydown="if(event.key===`Enter`)this.form.submit()"'),
};
// After login: a language choice, then a company choice, then the home page.
const wizard = (languageHtml, confirm) => `<div id=w>${languageHtml}</div><script>
function company() { w.innerHTML = '<ul><li onclick="${confirm ? 'void 0' : 'go(this)'}">Main</li><li tabindex=0 onclick="${confirm ? 'this.focus()' : 'go(this)'}" onkeydown="go(this)">Test Co</li></ul>'; }
function go(o) { location.href = '/home?c=' + encodeURIComponent(o.textContent); }
</script>`;
const wizards = {
  '/click': wizard('<ul><li>English</li><li onclick="company()">עברית</li></ul>', false),
  '/confirm': wizard('<ul><li tabindex=0 onkeydown="company()">עברית</li></ul>', true).replace('</script>', "document.querySelector('li').onclick = (e) => e.target.focus();</script>"),
  '/field': wizard('<input value="עברית" autofocus onkeydown="company()">', false),
};
// Same ids and classes as reported from the real screens; the layout is invented.
const dialogHome = `<div id=hd hidden><div id=companyName>Main</div><input class="searchInput" type=text></div><div id=out></div>
<a id=searchbottomHeader onclick="menu()">m</a><div class=subjectsMenuItem><a style="font-size:14px" onclick="document.title='wrong'">Plain</a></div>
<a id=personal_menu onclick="pm.hidden=false">me</a><div id=pm hidden><a onclick="fetch('/signout')">יציאה</a></div>
<div id=dlgs></div><div id=pop hidden></div><script>
const lang = '<div class=popupContent><select><option>עברית</option></select><div role=button tabindex=0 class=FirstDialogButton id=ok onclick="co()">OK</div></div>';
function co() { hd.hidden = false; dlgs.innerHTML = '<table class=selectCompanyDlgContent><tr><td><select></select><select id=sel></select></td><td><div role=button class=FirstDialogButton onclick="done()">OK</div></td></tr></table>';
  if (location.search === '?text') { sel.outerHTML = '<div id=ls><div onclick="pickT(this)">Main</div><div onclick="pickT(this)">Test Co 2</div><div onclick="pickT(this)">\\u200FTest\\u00A0Co</div></div>'; }
  else if (location.search === '?drop') { sel.outerHTML = '<div id=cb style="width:90px;height:20px"></div><div style="width:24px;height:24px" onclick="pop.hidden=false"></div>'; pop.innerHTML = '<input value="Main"><p onclick="fill1(this)">Main</p><p onclick="fill1(this)">Test Co 2</p><p onclick="fill1(this)">Test Co</p>'; }
  else if (location.search === '?type') { sel.outerHTML = '<input id=ty type=text oninput="chosen=this.value">'; }
  else if (location.search !== '?empty') setTimeout(() => { sel.innerHTML = '<option>Main</option><option>Test Co 2</option><option>Test  Co</option>'; }, 1000); }
let chosen;
function fill1(o) { chosen = cb.textContent = o.textContent; pop.hidden = true; }
function pickT(o) { chosen = o.textContent; }
function done() { companyName.textContent = chosen ?? sel.selectedOptions[0].text; dlgs.innerHTML = ''; }
let row = '';
function menu() { dlgs.innerHTML = '<div class=popupContent><b>חיפוש בתפריט</b><input id=q><div role=button onclick="list()">חיפוש</div><div id=res></div><div role=button onclick="open1()">הפעלה</div></div>'; }
function list() { res.innerHTML = [['R', q.value], ['F', 'Other -> ' + q.value], ['F', q.value], ['F', q.value + ' 2']].map(([t, n]) => '<li onclick="row=this.textContent"><i class=menu_item_' + t + '></i><span>' + n + '</span></li>').join(''); }
function open1() { if (row !== 'Plain') return; dlgs.innerHTML = '<div id=note>כבר התחברת למערכת כמשתמש אחר <button onclick="dlgs.innerHTML=out2()">אישור</button></div>'; }
function out2() { out.innerHTML = '<div style="font-size:20px">Plain</div><table><tr><th>A</th></tr><tr><td>' + companyName.textContent + '</td></tr><tr><td></td></tr></table>'; return ''; }
setTimeout(() => { dlgs.innerHTML = lang; ok.focus(); }, 3000);
</script>`;
const home = `<button class=company-name onclick="list.hidden=false">Main</button><div id=list hidden>
<div role=option onclick="pick(this)">Test Co 2</div><div role=option onclick="pick(this)">Test Co</div><div role=option onclick="list.hidden=true">Broken</div></div><input type=search><div id=r></div><div id=f></div><script>
function pick(o) { document.querySelector('.company-name').textContent = o.textContent; list.hidden = true; }
const c = new URLSearchParams(location.search).get('c'); if (c) document.querySelector('.company-name').textContent = c;
const names = ['Customers', 'Plain', 'Blank'];
document.querySelector('input').oninput = (e) => {
  r.innerHTML = names.filter(n => n === e.target.value).map(n => '<div role=option>' + n + '</div>').join('');
  r.onclick = () => e.target.value === 'Customers' ? virtual() : e.target.value === 'Blank' ? blank() : plain();
};
function blank() { f.innerHTML = '<h1>Blank</h1><table><tr><th>A</th></tr><tr><td></td></tr></table>'; }
function plain() { const v = document.querySelector('.company-name').textContent === 'Main' ? 'x' : document.querySelector('.company-name').textContent;
  f.innerHTML = '<h1>Plain</h1><table><tr><th>A</th></tr><tr><td>' + v + '</td></tr><tr><td>' + v + '</td></tr></table>'; }
function virtual() {
  f.innerHTML = '<h1>Customers</h1><div role=grid style="height:200px;overflow-y:auto"><div role=row><span role=columnheader>No</span><span role=columnheader>Name</span></div><div id=b style="position:relative;height:5000px"></div></div>';
  const g = f.querySelector('[role=grid]');
  const draw = () => { const s = Math.floor(g.scrollTop / 20); let h = '';
    for (let i = s; i < Math.min(250, s + 12); i++) h += '<div role=row aria-rowindex=' + (i + 1) + ' style="position:absolute;top:' + i * 20 + 'px"><span role=gridcell>' + (i + 1) + '</span><span role=gridcell>לקוח ' + (i + 1) + '</span></div>';
    b.innerHTML = h; };
  g.onscroll = draw; draw();
}</script>`;

let logins = 0;
let signouts = 0;
let homeBroken = false;
const token = 't'.repeat(32);
const fake = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (req.url === '/signout') signouts++;
  if (req.method === 'POST') {
    logins++;
    const user = new URLSearchParams(body);
    if (['bot', 'קלוד'].includes(user.get('u')) && user.get('p') === 'ok') {
      res.writeHead(303, { 'set-cookie': 's=1', location: req.url });
      return res.end();
    }
  }
  res.end(req.headers.cookie?.includes('s=1') ? (homeBroken ? '<p>Welcome</p>' : req.url.startsWith('/dialog') ? dialogHome : wizards[req.url] ?? home) : logins2[req.url] ?? login);
});
let env, web, api, base;
before(async () => {
  await once(fake.listen(0, '127.0.0.1'), 'listening');
  env = { PRIORITY_URL: `http://127.0.0.1:${fake.address().port}/`, PRIORITY_USER: 'bot', PRIORITY_PASSWORD: 'ok',
    PRIORITY_FORMS: 'Customers,Plain,Blank', BROWSER_PATH: process.env.BROWSER_PATH ?? '', TIMEOUT_MS: '4000' };
  web = new PriorityWeb(loadConfig(env));
  api = createApi(web, token);
  await once(api.listen(0, '127.0.0.1'), 'listening');
  base = `http://127.0.0.1:${api.address().port}`;
});
after(async () => { await web.close(); api.close(); fake.close(); fake.closeAllConnections(); api.closeAllConnections(); });

test('reads every row of a virtual grid', async () => {
  const r = await web.readForm('Customers', 1000);
  assert.equal(r.rows.length, 250);
  assert.deepEqual(r.rows[249], { No: '250', Name: 'לקוח 250' });
  assert.equal(r.complete, true);
});
test('marks a limited answer incomplete', async () => {
  const r = await web.readForm('Customers', 20);
  assert.equal(r.rows.length, 20);
  assert.equal(r.complete, false);
});
test('keeps identical rows, and queued reads do not mix', async () => {
  const [a, b] = await Promise.all([web.readForm('Plain'), web.readForm('Customers', 5)]);
  assert.deepEqual(a.rows, [{ A: 'x' }, { A: 'x' }]);
  assert.equal(b.rows.length, 5);
  assert.equal(logins, 1);
});
test('reads only from the configured company', async () => {
  const read = async (company) => {
    const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_COMPANY: company, TIMEOUT_MS: '1500' }));
    try { return await w.readForm('Plain'); } finally { await w.close(); }
  };
  const [ok, same, missing, broken] = await Promise.allSettled(['Test Co', 'Main', 'Nope', 'Broken'].map(read));
  assert.equal(ok.value.rows[0].A, 'Test Co');
  assert.equal(ok.value.company, 'Test Co');
  assert.equal(same.value.rows[0].A, 'x');
  assert.match(missing.reason.message, /nothing was read/);
  assert.match(broken.reason.message, /nothing was read/);
});
test('HTTP API guards access', async () => {
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await fetch(`${base}/forms`)).status, 401);
  assert.equal((await fetch(`${base}/forms`, { method: 'POST', headers })).status, 405);
  assert.equal((await fetch(`${base}/forms/Salaries`, { headers })).status, 403);
  assert.equal((await fetch(`${base}/forms/Plain?limit=0`, { headers })).status, 400);
  assert.equal((await (await fetch(`${base}/forms/Plain`, { headers })).json()).rows.length, 2);
});
test('signs in without a standard submit button', async () => {
  await Promise.all(['label', 'enter'].map(async (path) => {
    const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_URL: env.PRIORITY_URL + path }));
    try { assert.equal((await w.readForm('Plain')).rows.length, 2); } finally { await w.close(); }
  }));
});
test('snapshot marks known names and leaves out page text', async () => {
  const page = await web.openPage();
  const text = JSON.stringify(await snapshot(page, { company: 'Main' }));
  const short = summary({ home: await snapshot(page, { company: 'Main' }) });
  await page.close();
  assert.match(short, /\*company\* f0 button "company-name"/);
  assert.doesNotMatch(short, /Main|Test Co/);
  assert.match(text, /"match":\["company"\],"tag":"button"/);
  assert.doesNotMatch(text, /Main|Test Co/);
});
test('goes through the language and company screens', async () => {
  await Promise.all(Object.keys(wizards).map(async (path) => {
    const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_URL: env.PRIORITY_URL + path.slice(1), PRIORITY_COMPANY: 'Test Co', TIMEOUT_MS: '9000' }));
    try {
      const r = await w.readForm('Plain');
      assert.equal(r.rows[0].A, 'Test Co', path);
      assert.equal((await w.readForm('Plain')).rows[0].A, 'Test Co', `${path} again`);
    } finally { await w.close(); }
  }));
});
test('uses the company dialog and the menu search, then signs out', async () => {
  const make = (company, path = 'dialog') => new PriorityWeb(loadConfig({ ...env, PRIORITY_URL: env.PRIORITY_URL + path, PRIORITY_COMPANY: company, TIMEOUT_MS: '9000' }));
  const [text, ok, bad, empty] = [make('Test Co', 'dialog?text'), make('Test Co'), make('Nope'), make('Test Co', 'dialog?empty')];
  const [asText, read, refused, unread] = await Promise.allSettled([text, ok, bad, empty].map((w) => w.readForm('Plain')));
  await Promise.all([text, ok, bad, empty].map((w) => w.close()));
  assert.ok(signouts >= 2);
  assert.match(asText.value?.rows[0].A ?? asText.reason.message, /^\W?Test.Co$/);
  assert.equal(read.value?.rows[0].A, 'Test Co', read.reason?.message);
  assert.deepEqual(refused.reason.choices, ['Main', 'Test Co 2', 'Test Co', 'OK']);
  assert.deepEqual(unread.reason.choices, ['OK']);
});
test('a blank form is not reported as an empty table', async () => {
  await assert.rejects(web.readForm('Blank'), /shows no records/);
});
test('opens or types into a company field without a list', async () => {
  await Promise.all(['drop', 'type'].map(async (kind) => {
    const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_URL: `${env.PRIORITY_URL}dialog?${kind}`, PRIORITY_COMPANY: 'Test Co', TIMEOUT_MS: '9000' }));
    try { assert.equal((await w.readForm('Plain')).rows[0].A, 'Test Co', kind); } finally { await w.close(); }
  }));
});
test('shows the names found by opening the company field', async () => {
  const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_URL: `${env.PRIORITY_URL}dialog?drop`, PRIORITY_COMPANY: 'Nope', TIMEOUT_MS: '9000' }));
  try {
    await assert.rejects(w.readForm('Plain'), (e) => e.choices.includes('Test Co') && e.choices.includes('Test Co 2'));
  } finally { await w.close(); }
});
test('signs in with a Hebrew username', async () => {
  const w = new PriorityWeb(loadConfig({ ...env, PRIORITY_USER: 'קלוד' }));
  try { assert.equal((await w.readForm('Plain')).rows.length, 2); } finally { await w.close(); }
});
test('a failed login is tried only once', async () => {
  const bad = new PriorityWeb(loadConfig({ ...env, PRIORITY_PASSWORD: 'no', TIMEOUT_MS: '1000' }));
  const start = logins;
  await assert.rejects(bad.readForm('Plain'), /still on the login screen/);
  await assert.rejects(bad.readForm('Plain'), /still on the login screen/);
  assert.equal(logins, start + 1);
  await bad.close();
});
test('an unknown home screen is not reported as a refused password', async () => {
  const w = new PriorityWeb(loadConfig({ ...env, TIMEOUT_MS: '1000' }));
  homeBroken = true;
  try { await assert.rejects(w.readForm('Plain'), /Steps done: login/); } finally { homeBroken = false; await w.close(); }
});
test('MCP server lists and reads forms', async () => {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/mcp.js'], env: { ...process.env, ...env } }));
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ['list_forms', 'read_form']);
  const r = await client.callTool({ name: 'read_form', arguments: { form: 'Plain' } });
  assert.equal(JSON.parse(r.content[0].text).rows.length, 2);
  await client.close();
});
