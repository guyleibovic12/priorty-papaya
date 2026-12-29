/**
 * Page structure for tuning selectors.json: no field values, texts or grid
 * contents. Elements whose text equals one of `known` ({ label: text }) are
 * marked with the label, not the text.
 */
export async function snapshot(page, known = {}) {
  const frames = page.context().pages().flatMap((p) => p.frames());
  return Promise.all(frames.map((f) => f.evaluate((labels) => {
    const base = 'input,button,a,table,th,iframe,h1,h2,[role],[tabindex],[onclick]';
    const pointer = (el) => el && getComputedStyle(el).cursor === 'pointer';
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const text = el.textContent.length < 200 ? el.textContent.trim() : '';
      const match = Object.keys(labels).filter((k) => labels[k] && labels[k] === text);
      if (!match.length && !el.matches(base) && !(pointer(el) && !pointer(el.parentElement))) continue;
      const attr = (name) => el.getAttribute(name) || undefined;
      out.push({
        match: match.length ? match : undefined,
        tag: el.tagName.toLowerCase(),
        id: el.id || undefined,
        class: attr('class'),
        type: attr('type'),
        name: attr('name'),
        placeholder: attr('placeholder'),
        role: attr('role'),
        rowIndex: attr('aria-rowindex'),
        visible: el.getClientRects().length > 0,
        parent: el.parentElement ? `${el.parentElement.tagName.toLowerCase()}.${el.parentElement.getAttribute('class') ?? ''}` : undefined,
      });
      if (out.length === 3000) break;
    }
    return out;
  }, known).catch(() => [])));
}
