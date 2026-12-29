/** Page structure for tuning selectors.json: no field values, texts or grid contents. */
export async function snapshot(page) {
  const frames = page.context().pages().flatMap((p) => p.frames());
  return Promise.all(frames.map((f) => f.evaluate(() =>
    [...document.querySelectorAll('input,button,table,th,iframe,h1,h2,[role]')].slice(0, 1500).map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      class: el.getAttribute('class') || undefined,
      type: el.getAttribute('type') || undefined,
      role: el.getAttribute('role') || undefined,
      rowIndex: el.getAttribute('aria-rowindex') || undefined,
      visible: el.getClientRects().length > 0,
      parent: el.parentElement ? `${el.parentElement.tagName.toLowerCase()}.${el.parentElement.getAttribute('class') ?? ''}` : undefined,
    }))).catch(() => [])));
}
