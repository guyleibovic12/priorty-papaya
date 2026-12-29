import { chromium } from 'playwright-core';

export const MAX_ROWS = 1000;

/** An error caused by the request itself, with the HTTP status to answer. */
export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Reads forms through the Priority web UI. It never edits a field or saves. */
export class PriorityWeb {
  #queue = Promise.resolve();
  #loginError = null;

  /** Optional hooks: onStep(name, page) on the way to a form, onStuck(page) when a step fails. */
  constructor(config, { onStep = async () => {}, onStuck = async () => {} } = {}) {
    this.config = config;
    this.onStep = onStep;
    this.onStuck = onStuck;
  }

  listForms() {
    return this.config.forms;
  }

  /** Calls run one at a time: they share a single Priority session. */
  readForm(form, limit = 100) {
    if (!this.config.forms.includes(form)) {
      return Promise.reject(new RequestError(403, `Form is not in PRIORITY_FORMS: ${form}`));
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ROWS) {
      return Promise.reject(new RequestError(400, `limit must be a whole number from 1 to ${MAX_ROWS}`));
    }
    const result = this.#queue.then(() => this.#read(form, limit));
    this.#queue = result.catch(() => {});
    return result;
  }

  async #read(form, limit) {
    const s = this.config.selectors;
    // A fresh page per read, so a grid left from another form is never returned.
    const page = await this.openPage();
    try {
      await this.#openForm(page, form);
      await page.locator(s.formTitle).getByText(form, { exact: true }).first().waitFor();
      const grid = page.locator(s.grid).first();
      await grid.waitFor();
      return { form, company: this.config.company ?? 'default (not checked)', ...(await this.#readGrid(page, grid, limit)) };
    } catch (e) {
      await this.onStuck(page);
      throw e;
    } finally {
      await page.close();
    }
  }

  /** Finds the form through the search box, else through the subject menu. */
  async #openForm(page, form) {
    const { timeout, selectors: s } = this.config;
    const named = (selector) => page.locator(selector).getByText(form, { exact: true })
      .or(page.locator(selector).and(page.getByText(form, { exact: true }))).first();
    const search = page.locator(s.menuSearch).first();
    await this.onStep('home', page);
    await search.click();
    await search.pressSequentially(form, { delay: 40 });
    const found = await named(s.menuResult).waitFor({ timeout: Math.min(6000, timeout) }).then(() => true, () => false);
    await this.onStep('search', page);
    if (found) {
      await named(s.menuResult).click();
    } else {
      await search.fill('');
      await page.keyboard.press('Escape');
      await named(s.subject).click({ timeout: Math.min(6000, timeout) });
      await named(s.menuItem).waitFor({ timeout: Math.min(6000, timeout) }).catch(() => {});
      await this.onStep('submenu', page);
      await named(s.menuItem).click({ timeout: 2000 });
    }
    await page.waitForTimeout(500);
  }

  /** Opens a signed-in page on the Priority home screen. */
  async openPage() {
    if (this.#loginError) throw this.#loginError;
    const { url, headless, browser, timeout } = this.config;
    if (!this.browser?.isConnected()) {
      this.browser = await chromium.launch({ headless, ...browser });
      this.context = await this.browser.newContext();
      this.context.setDefaultTimeout(timeout);
    }
    const page = await this.context.newPage();
    try {
      await page.goto(url);
      const pickedCompany = await this.#reachHome(page);
      await this.#useCompany(page, pickedCompany);
      return page;
    } catch (e) {
      await this.onStuck(page);
      await page.close();
      throw e;
    }
  }

  /**
   * Goes through whichever start screens appear: login, language, company.
   * Returns whether the company was picked on the way.
   */
  async #reachHome(page) {
    const { user, password, company, language, timeout, selectors: s } = this.config;
    const passwordField = page.locator(s.password).first();
    const home = page.locator(s.menuSearch).first();
    const choices = [['language', language], ['company', company]].filter(([, text]) => text)
      .map(([name, text]) => ({ name, option: page.getByText(text, { exact: true }).first(), clicked: 0, entered: false }));
    const done = [];
    let lastStep = Date.now();
    let blindEnter = false;
    let dialogSince = 0;
    let dialogEnters = 0;
    let homeSince = 0;
    const step = (name) => { done.push(name); lastStep = Date.now(); };

    // Each step gets the full timeout: the first load after login can be slow.
    while (Date.now() - lastStep < timeout) {
      await page.waitForTimeout(250);
      if (await passwordField.isVisible()) {
        if (done.includes('login')) continue;
        await page.locator(s.username).first().fill(user);
        await passwordField.fill(password);
        await this.#submitLogin(page, passwordField);
        step('login');
        continue;
      }
      if (await page.locator(s.companyDialog).first().isVisible()) {
        await this.#pickInDialog(page);
        step('company');
        continue;
      }
      const dialog = await page.locator(s.dialogOk).first().isVisible();
      if (!dialog && await home.isVisible()) {
        homeSince ||= Date.now();
        // The company dialog opens over the home screen, a moment after it.
        if (!company || done.includes('company') || await this.#showsCompany(page)
          || Date.now() - homeSince > Math.min(4000, timeout / 3)) return done.includes('company');
        continue;
      }
      homeSince = 0;
      dialogSince = dialog ? dialogSince || Date.now() : 0;
      let choice;
      for (const c of choices) if (!choice && !c.entered && await c.option.isVisible()) choice = c;
      if (choice && !choice.clicked) {
        // The option can close by itself between the check and the click.
        await choice.option.click({ timeout: 2000 }).catch(() => {});
        choice.clicked = Date.now();
        step(choice.name);
      } else if (choice && Date.now() - choice.clicked > 2000) {
        await page.keyboard.press('Enter');
        choice.entered = true;
        lastStep = Date.now();
      } else if (!choice && dialog) {
        // The language dialog may keep its choice in a list, where it is not page text.
        if (dialogEnters < 2 && Date.now() - dialogSince > 1500) {
          await page.keyboard.press('Enter');
          dialogEnters++;
          dialogSince = 0;
          lastStep = Date.now();
        }
      } else if (!choice && !blindEnter && (done.at(-1) ?? 'login') === 'login' && Date.now() - lastStep > Math.min(8000, timeout / 3)) {
        // The language may be preselected in a field, where it is not page text.
        await page.keyboard.press('Enter');
        blindEnter = true;
        lastStep = Date.now();
      }
    }
    const seen = [];
    for (const name of ['menuSearch', 'currentCompany', 'companyDialog', 'dialogOk']) {
      if (await page.locator(s[name]).first().isVisible()) seen.push(name);
    }
    const refused = done.includes('login') && await passwordField.isVisible();
    const error = new Error(refused
      ? 'Login: still on the login screen. The username or password was refused, or the form was not sent. Not trying again until restart.'
      : `The home screen was not recognized. Steps done: ${done.join(', ') || 'none'}. On screen: ${seen.join(', ') || 'nothing known'}. Enter pressed: ${dialogEnters + Number(blindEnter)}. selectors.json needs adjusting.`);
    // Repeated failures can lock the Priority user, so never retry by itself.
    if (done.includes('login')) this.#loginError = error;
    throw error;
  }

  #showsCompany(page) {
    const { company, selectors: s } = this.config;
    return page.locator(s.currentCompany).getByText(company, { exact: true })
      .or(page.locator(s.currentCompany).and(page.getByText(company, { exact: true }))).first().isVisible();
  }

  /** Picks the configured company in Priority's own dialog and confirms it. */
  async #pickInDialog(page) {
    const { company, timeout, selectors: s } = this.config;
    const dialog = page.locator(s.companyDialog).first();
    if (company) {
      const clean = (t) => t.replace(/\s+/g, ' ').trim();
      const wanted = clean(company);
      const text = dialog.getByText(company, { exact: true }).filter({ visible: true }).first();
      let picked = false;
      let names = [];
      // The dialog opens before its list is filled.
      for (const end = Date.now() + Math.min(15000, timeout); !picked && Date.now() < end; await page.waitForTimeout(250)) {
        names = [];
        for (const list of await dialog.locator('select').all()) {
          const options = (await list.locator('option').allTextContents()).map(clean);
          names.push(...options.filter(Boolean));
          if (options.includes(wanted)) {
            await list.selectOption({ index: options.indexOf(wanted) });
            picked = true;
            break;
          }
        }
        if (!picked && await text.isVisible()) {
          await text.click();
          picked = true;
        }
      }
      if (!picked) {
        throw Object.assign(new Error(names.length
          ? 'The company in PRIORITY_COMPANY is not in the list Priority offers this user, so nothing was read.'
          : 'The company dialog opened, but its list could not be read, so nothing was read. .env needs no change.'), { choices: names });
      }
    }
    await page.locator(s.dialogOk).last().click();
    await dialog.waitFor({ state: 'hidden' });
  }

  /** Submits once: a standard submit button, else a button with a login label, else Enter. */
  async #submitLogin(page, passwordField) {
    const standard = page.locator(this.config.selectors.submit).first();
    const labelled = page.getByRole('button', { name: /^\s*(כניסה|התחבר|התחברות|היכנס|log ?in|sign ?in)\s*$/i }).first();
    if (await standard.isVisible()) await standard.click();
    else if (await labelled.isVisible()) await labelled.click();
    else await passwordField.press('Enter');
  }

  /** Switches to the configured company, and fails unless the screen then shows it. */
  async #useCompany(page, picked) {
    const { company, timeout, selectors: s } = this.config;
    if (!company) return;
    if (picked && await page.getByText(company, { exact: true }).first().waitFor({ timeout: 5000 }).then(() => true, () => false)) return;
    const current = page.locator(s.currentCompany).first();
    try {
      await current.waitFor();
      if (await this.#showsCompany(page)) return;
      await current.click();
      const dialog = page.locator(s.companyDialog).first();
      const option = page.locator(s.companyOption).filter({ has: page.getByText(company, { exact: true }) })
        .or(page.locator(s.companyOption).and(page.getByText(company, { exact: true }))).first();
      await dialog.or(option).first().waitFor();
      if (await dialog.isVisible()) await this.#pickInDialog(page);
      else await option.click();
      for (const end = Date.now() + timeout; !(await this.#showsCompany(page)); await page.waitForTimeout(200)) {
        if (Date.now() > end) throw new Error('The company did not change');
      }
      await page.locator(s.menuSearch).first().waitFor();
    } catch (e) {
      if (e.choices) throw e;
      throw new Error(`Could not confirm the company "${company}", so nothing was read. Check PRIORITY_COMPANY and selectors.json.`);
    }
  }

  async #readGrid(page, grid, limit) {
    const { header, row, cell } = this.config.selectors;
    const columns = (await grid.locator(header).allInnerTexts()).map((t) => t.trim());
    const rows = new Map();
    let indexed = true;
    let atEnd = false;
    let idle = 0;
    while (rows.size <= limit && idle < 3) {
      const before = rows.size;
      const seen = await grid.locator(row).evaluateAll(
        (els, cellSel) => els.map((el) => ({
          index: el.getAttribute('aria-rowindex'),
          cells: [...el.querySelectorAll(cellSel)].map((c) => (c.querySelector('input')?.value ?? c.innerText).trim()),
        })),
        cell,
      );
      seen.forEach((r, i) => {
        if (r.index === null) indexed = false;
        rows.set(r.index ?? `pos-${i}`, r.cells);
      });
      // Without row indexes, rows met after scrolling cannot be told from repeats.
      const moved = await grid.evaluate((el, scroll) => {
        let box = el;
        while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) {
          box = box.parentElement;
        }
        if (!box) return false;
        const top = box.scrollTop;
        if (box.scrollHeight - top - box.clientHeight <= 1) return false;
        if (scroll) box.scrollTop = top + box.clientHeight * 0.8;
        return true;
      }, indexed);
      atEnd = !moved;
      if (!indexed) break;
      idle = rows.size === before && atEnd ? idle + 1 : 0;
      await page.waitForTimeout(200);
    }
    const all = [...rows.values()];
    const bad = all.find((r) => r.length !== columns.length);
    if (bad) {
      throw new Error(`Grid has ${columns.length} headers but a row has ${bad.length} cells. Adjust selectors.json.`);
    }
    if (new Set(columns).size !== columns.length) {
      throw new Error('Grid has repeated or empty column names. Adjust selectors.json.');
    }
    return {
      columns,
      rows: all.slice(0, limit).map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))),
      // false: the form holds, or may hold, rows that are not in this answer
      complete: atEnd && all.length <= limit,
    };
  }

  async close() {
    await this.browser?.close();
  }
}
