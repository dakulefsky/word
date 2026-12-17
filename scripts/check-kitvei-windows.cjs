'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { _electron: electron } = require('playwright');

const title = 'בראשית Genesis';
const passage = 'בראשית ברא אלהים';
const locales = [
  { lang: 'he', titleQuery: 'בראשית', textQuery: 'ברא', library: 'ספריית כתבי הקודש',
    review: 'הצגת ציטוט בכתב', insert: 'הוספת ציטוט', close: 'סגירת כתבי הקודש' },
  { lang: 'en', titleQuery: 'Genesis', textQuery: 'created', library: 'Kitvei Hakodesh Library',
    review: 'Review quotation in Ktav', insert: 'Insert Quotation', close: 'Close Kitvei Hakodesh' },
];

async function seedLibrary(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      CREATE TABLE category (id INTEGER PRIMARY KEY, parentId INTEGER, title TEXT, level INTEGER, orderIndex INTEGER);
      CREATE TABLE category_closure (ancestorId INTEGER, descendantId INTEGER, depth INTEGER);
      CREATE TABLE book (id INTEGER PRIMARY KEY, categoryId INTEGER, title TEXT, orderIndex INTEGER, isBaseBook INTEGER, totalLines INTEGER);
      CREATE TABLE author (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE book_author (bookId INTEGER, authorId INTEGER);
      CREATE TABLE line (id INTEGER PRIMARY KEY, bookId INTEGER, lineIndex INTEGER, content TEXT);
      CREATE INDEX idx_line_book_index ON line(bookId, lineIndex);
      CREATE TABLE tocText (id INTEGER PRIMARY KEY, text TEXT);
      CREATE TABLE tocEntry (id INTEGER PRIMARY KEY, bookId INTEGER, parentId INTEGER, level INTEGER, lineId INTEGER, hasChildren INTEGER, textId INTEGER);
      CREATE TABLE line_note (lineId INTEGER, noteIndex INTEGER, charPos INTEGER, hasMarker INTEGER, body BLOB);
      INSERT INTO category VALUES (1, NULL, 'תורה Torah', 0, 0);
      INSERT INTO category_closure VALUES (1, 1, 0);
      INSERT INTO book VALUES (1, 1, '${title}', 1, 1, 2);
      INSERT INTO line VALUES (10, 1, 0, '${passage}'), (11, 1, 1, 'In the beginning God created');
      INSERT INTO tocText VALUES (1, 'פרק א');
      INSERT INTO tocEntry VALUES (1, 1, NULL, 0, 10, 0, 1);
    `);
  } finally {
    db.close();
  }
}

async function run(binary, root) {
  const libraryFile = path.join(process.env.APPDATA, 'otzaria', 'books', 'seforim.db');
  // This script runs on a disposable Windows Actions runner with an isolated Ktav profile.
  await seedLibrary(libraryFile);
  const app = await electron.launch({ executablePath: path.resolve(binary), args: ['--user-data-dir=' + root], timeout: 60000 });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(20000);
    const editor = page.locator('.ktav-editor');
    await editor.waitFor();
    await page.setViewportSize({ width: 1100, height: 750 });
    for (const locale of locales) {
      if (locale.lang === 'en') {
        await page.getByRole('button', { name: 'קובץ', exact: true }).click();
        await page.getByRole('menuitem', { name: 'הגדרות…', exact: true }).click();
        await page.getByRole('combobox', { name: 'שפת הממשק' }).selectOption('en');
        await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
      }
      await editor.fill('Manuscript');
      await page.getByRole('button', { name: locale.library, exact: true }).click();
      const library = page.getByRole('complementary', { name: locale.library, exact: true });
      const frame = library.frameLocator('iframe');
      await frame.locator('html[lang="' + locale.lang + '"]').waitFor({ timeout: 60000 });
      const titleSearch = frame.locator('.home-search-bar__field');
      await titleSearch.fill(locale.titleQuery);
      await frame.getByRole('option').filter({ hasText: title }).first().click({ timeout: 90000 });
      const line = frame.locator('.lines-content .line').filter({ hasText: passage }).first();
      await line.waitFor({ timeout: 30000 });
      console.log(locale.lang + ' found and opened ' + title);

      await line.click();
      await page.keyboard.press('Control+f');
      const textSearch = frame.locator('input[data-ctrlf-enabled]');
      await textSearch.fill(locale.textQuery);
      await textSearch.press('Enter');
      await frame.locator('.lines-content .line').filter({ hasText: locale.textQuery }).first().waitFor();
      await textSearch.press('Escape');
      console.log(locale.lang + ' searched book text for ' + locale.textQuery);

      await line.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      });
      await line.click({ button: 'right' });
      await frame.getByText(locale.review, { exact: true }).click();
      assert.equal(await editor.innerText(), 'Manuscript');
      await page.getByRole('button', { name: locale.insert, exact: true }).click();
      const citation = editor.locator('[data-ktav-source]');
      assert.match(await editor.innerText(), /בראשית ברא אלהים/);
      assert.ok((await citation.getAttribute('data-ktav-source')).includes(title));
      assert.equal(await library.isVisible(), true);
      console.log(locale.lang + ' reviewed and inserted the passage and its source');
      await page.getByRole('button', { name: locale.close, exact: true }).click();
    }
  } finally {
    await app.close();
  }
}

(async () => {
  assert.equal(process.platform, 'win32');
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Use a disposable Windows Actions runner.');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ktav-library-audit-'));
  try {
    await run(process.argv[2], root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
