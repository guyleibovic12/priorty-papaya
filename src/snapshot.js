import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/**
 * Page structure for tuning selectors.json: no field values, texts or grid
 * contents. Elements whose text equals one of `known` ({ label: text }) are
 * marked with the label, not the text. `full` keeps plain layout elements too.
 */
export async function snapshot(page, known = {}, full = false) {
  const frames = page.context().pages().flatMap((p) => p.frames());
  return Promise.all(frames.map((f) => f.evaluate(([labels, all]) => {
    const base = 'input,button,select,a,table,th,iframe,h1,h2,[role],[tabindex],[onclick]';
    const pointer = (el) => el && getComputedStyle(el).cursor === 'pointer';
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const text = el.textContent.length < 200 ? el.textContent.trim() : '';
      const match = Object.keys(labels).filter((k) => labels[k] && (labels[k] === text || labels[k] === el.value));
      if (!all && !match.length && !el.closest('.selectCompanyDlgContent') && !el.matches(base) && !(pointer(el) && !pointer(el.parentElement))) continue;
      const attr = (name) => el.getAttribute(name) || undefined;
      out.push({
        dialog: el.closest('.selectCompanyDlgContent') ? true : undefined,
        match: match.length ? match : undefined,
        tag: el.tagName.toLowerCase(),
        id: el.id || undefined,
        class: attr('class'),
        type: attr('type'),
        options: el.tagName === 'SELECT' ? String(el.options.length) : undefined,
        name: attr('name'),
        placeholder: attr('placeholder'),
        role: attr('role'),
        rowIndex: attr('aria-rowindex'),
        visible: el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        parent: el.parentElement ? `${el.parentElement.tagName.toLowerCase()}.${el.parentElement.getAttribute('class') ?? ''}` : undefined,
      });
      if (out.length === 3000) break;
    }
    return out;
  }, [known, full]).catch(() => [])));
}

/** The structure of the company dialog alone, hidden parts included. */
export const dialogSummary = (frames) => summary({ dialog: frames.map((els) => els.filter((e) => e.dialog)) }, 60, true);

/** One short line per distinct visible element. `screens` is { name: snapshot }. */
export function summary(screens, maxLines = 250, hidden = false) {
  return Object.entries(screens).map(([name, frames]) => {
    const counts = new Map();
    frames.forEach((elements, i) => elements.filter((e) => hidden || e.visible || e.match).forEach((e) => {
      const attrs = ['type', 'options', 'name', 'placeholder', 'role'].filter((k) => e[k]).map((k) => `[${k}=${e[k]}]`).join('');
      const line = `${e.visible ? '' : '(hidden) '}${e.match ? `*${e.match}* ` : ''}f${i} ${e.tag}${e.id ? `#${e.id}` : ''}${e.class ? ` "${e.class}"` : ''}${attrs} < ${e.parent}`.slice(0, 220);
      counts.set(line, (counts.get(line) ?? 0) + 1);
    }));
    const lines = [...counts].map(([line, n]) => (n > 1 ? `${line} x${n}` : line)).sort((a, b) => /^(\(hidden\) )?\*/.test(b) - /^(\(hidden\) )?\*/.test(a));
    return `== ${name} (${lines.length})\n${lines.slice(0, maxLines).join('\n')}`;
  }).join('\n');
}

/** Saves the full report, and on Windows copies its summary for pasting into a chat. */
export function saveReport(file, screens) {
  writeFileSync(file, JSON.stringify(screens, null, 1));
  const text = summary(screens);
  writeFileSync(file.replace(/\.json$/, '.txt'), text);
  if (process.platform !== 'win32') return false;
  return spawnSync('clip', { input: Buffer.from(`\uFEFF${text}`, 'utf16le') }).status === 0;
}
