'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const JSZip = require('jszip');
const { PDFDocument } = require('pdf-lib');
const { _electron: electron } = require(process.env.KTAV_PLAYWRIGHT_MODULE || 'playwright');
const { version } = require('../package.json');

const [binary, launchMode, installDirectory] = process.argv.slice(2);
const seedUpgrade = launchMode === '--seed-upgrade';
const unpackagedApp = seedUpgrade ? undefined : launchMode;
const upgradeProfile = process.env.KTAV_UPGRADE_PROFILE;
const upgradeMarker = 'Ktav upgrade verification ספר לדוגמה';
assert.ok(binary, 'Pass the path to Ktav.exe or an Electron executable.');
const manuscript = '<p dir="rtl">תחילת הספר <span data-ktav-source="ברכות ב ע״א">ברכות ב ע״א</span></p>'
  + '<hr class="ktav-page-break">'
  + '<p dir="ltr">Second page <span data-ktav-source="ברכות ב ע״א">ברכות ב ע״א</span></p>';

async function withDesktop(profile, work) {
  const app = await electron.launch({
    executablePath: path.resolve(binary),
    args: [...(unpackagedApp ? [path.resolve(unpackagedApp)] : []), `--user-data-dir=${profile}`],
    timeout: 60_000,
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12_000);
    await page.locator('.ktav-editor').waitFor();
    await work(page, app);
  } finally {
    await app.evaluate(({ app }) => setTimeout(() => app.exit(0), 50)).catch(() => {});
    await app.close();
  }
}

async function installPackage(file, directory) {
  assert.equal(process.platform, 'win32', 'Windows setup requires Windows.');
  const { spawnWindowsInstaller } = require('../electron/updater.cjs');
  const child = spawnWindowsInstaller(path.resolve(file), path.resolve(directory));
  await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Ktav setup exited with ${code ?? signal}.`));
    });
  });
}

async function seedPreviousWorkspace() {
  assert.ok(upgradeProfile, 'The Windows upgrade test requires an isolated user profile.');
  await withDesktop(upgradeProfile, async (page) => {
    assert.notEqual(await page.evaluate(() => window.ktavElectron.appVersion), version);
    await page.locator('.ktav-editor').fill(upgradeMarker);
    await page.waitForFunction(async (text) => {
      const saved = await window.ktavElectron.loadWorkspace();
      return saved?.documents?.some((document) => document.contentHtml.includes(text));
    }, upgradeMarker, { timeout: 25_000 });
  });
}

async function run() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ktav-smoke-'));
  const profile = upgradeProfile || path.join(root, 'profile');
  try {
    await withDesktop(profile, async (page, app) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      assert.equal(await app.evaluate(({ app }) => app.isPackaged), !unpackagedApp);
      assert.equal(await page.evaluate(() => window.ktavElectron.appVersion), version);
      if (upgradeProfile) {
        await page.locator('.ktav-editor').getByText(upgradeMarker, {exact:true}).waitFor();
        console.log('The upgraded Ktav opened the manuscript saved by the previous version.');
      }
      assert.equal(await page.locator('html').getAttribute('lang'), 'he');
      await page.setViewportSize({ width: 820, height: 650 });
      const helpButton = page.getByRole('button', { name: 'מדריך למשתמש', exact: true });
      const helpBounds = await helpButton.boundingBox();
      assert.ok(helpBounds && helpBounds.x >= 0 && helpBounds.x + helpBounds.width <= 820);
      await page.keyboard.press('F1');
      const guide = page.getByRole('dialog', { name: 'מדריך למשתמש' });
      const guideSearch = guide.getByRole('searchbox', { name: 'חיפוש במדריך' });
      await guideSearch.fill('מראי מקומות');
      await guide.getByRole('heading', { name: 'מפתח מראי מקומות', exact: true }).waitFor();
      await guideSearch.fill('no such guide topic');
      await guide.getByRole('status').getByText('לא נמצאו נושאים מתאימים. נסו חיפוש קצר יותר.').waitFor();
      await page.keyboard.press('Escape');
      await guide.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'כלים', exact: true }).click();
      await page.getByRole('menuitem', { name: 'בדיקת עדכונים…', exact: true }).click();
      const updates = page.getByRole('dialog', { name: 'עדכוני כתב' });
      await page.keyboard.press('F1');
      await guide.getByRole('button', { name: 'קבצים ושחזור', pressed: true }).waitFor();
      await page.keyboard.press('Escape');
      await updates.waitFor();
      await updates.getByRole('button', { name: 'סגירה', exact: true }).first().click({ timeout: 20_000 });
      const brand = page.locator('img[src$="/brand/ktav-icon.png"]').first();
      await brand.waitFor();
      assert.ok(await brand.evaluate((image) => image.complete && image.naturalWidth > 0));
      assert.ok(await page.evaluate(async () => {
        const [english, hebrew] = await Promise.all([
          window.ktavElectron.loadEnglishDictionary(),
          window.ktavElectron.loadHebrewDictionary(),
        ]);
        return english.dic.length > 10000 && hebrew.dic.length > 1000000;
      }), 'Packaged offline dictionaries should load.');
      if (!unpackagedApp) {
        const library = new URL(await page.evaluate(() => window.ktavElectron.openKitveiHakodesh()));
        assert.equal(library.hostname, '127.0.0.1');
        const response = await fetch(library, { signal: AbortSignal.timeout(10_000) });
        assert.equal(response.status, 200);
        assert.match(await response.text(), /<html/i);
      }

      const editor = page.locator('.ktav-editor');
      const originalDirection = await editor.getAttribute('dir');
      await page.getByRole('button', { name: 'קובץ', exact: true }).click();
      await page.getByRole('menuitem', { name: 'הגדרות…', exact: true }).click();
      await page.getByRole('combobox', { name: 'שפת הממשק' }).selectOption('en');
      await page.getByRole('dialog', { name: 'Settings' }).waitFor();
      assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
      await page.getByRole('button', { name: 'Close dialog' }).click();

      const checkSelectionFontSize = async (label, targetSize) => {
        await editor.evaluate((element) => {
          element.innerHTML = '<p><span style="font-size: 15.25pt">שלום English</span><span style="font-size: 9pt"> unchanged</span></p>';
          element.focus();
          const text = element.querySelector('span').firstChild;
          element.ownerDocument.getSelection().setBaseAndExtent(text, text.length, text, 0);
          element.dispatchEvent(new InputEvent('input', { bubbles: true }));
        });
        const fontSize = page.getByRole('combobox', { name: label, exact: true });
        await page.waitForFunction((name) => [...document.querySelectorAll('select')].some(
          (element) => element.getAttribute('aria-label') === name && element.value === '15.25',
        ), label);
        await fontSize.focus();
        await fontSize.selectOption(targetSize);
        assert.equal(await fontSize.inputValue(), targetSize);
        assert.deepEqual(await editor.locator('p > span').evaluateAll((spans) => spans.map((span) => span.style.fontSize)), [`${targetSize}pt`, '9pt']);
        assert.equal(await editor.locator('p').innerText(), 'שלום English unchanged');
      };
      await checkSelectionFontSize('Font size', '20');

      const checkHeadingAndToolbar = async ({ style, toolbar, more, outline, title, direction }) => {
        await page.setViewportSize({ width: 560, height: 650 });
        await editor.evaluate((element, fixture) => {
          element.innerHTML = `<p dir="${fixture.direction}">${fixture.title}</p><p>Body text</p>`;
          element.focus();
          element.ownerDocument.getSelection().collapse(element.querySelector('p').firstChild, 3);
          element.dispatchEvent(new InputEvent('input', { bubbles: true }));
        }, { title, direction });
        await page.getByRole('combobox', { name: style, exact: true }).selectOption('h2');
        const heading = editor.getByRole('heading', { name: title, exact: true });
        assert.equal(await heading.getAttribute('dir'), direction);
        assert.equal(await heading.evaluate((el) => getComputedStyle(el).direction), direction);
        assert.equal(await editor.getByText('Body text', { exact: true }).evaluate((el) => el.localName), 'p');

        await page.getByRole('button', { name: outline, exact: true }).click();
        await page.getByRole('button', { name: title, exact: true }).click();
        await page.getByRole('button', { name: outline, exact: true }).click();

        const toggle = page.getByRole('button', { name: more, exact: true });
        if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
        for (const name of [toolbar, more]) {
          assert.equal(await page.getByRole('group', { name, exact: true }).evaluate((el) =>
            el.scrollWidth <= el.clientWidth), true, name + ' should fit without sideways scrolling');
        }
        await toggle.click();
        await page.setViewportSize({ width: 820, height: 650 });
      };
      await checkHeadingAndToolbar({
        style: 'Paragraph style', toolbar: 'Formatting toolbar', more: 'More formatting',
        outline: 'Document Outline', title: 'English chapter', direction: 'ltr',
      });

      await page.keyboard.press('F1');
      const englishGuide = page.getByRole('dialog', { name: 'User Guide' });
      await englishGuide.getByRole('searchbox', { name: 'Search the guide' }).fill('מראי מקומות');
      await englishGuide.getByRole('heading', { name: 'Index of Sources' }).waitFor();
      await page.keyboard.press('Escape');

      if (!unpackagedApp) {
        await page.getByRole('button', { name: 'tools', exact: true }).click();
        await page.getByRole('menuitem', { name: /Kitvei Hakodesh — Sefer Library/ }).click();
        await page.frameLocator('iframe[title="Kitvei Hakodesh Library"]')
          .locator('html[lang="en"][dir="rtl"]').waitFor({ state: 'attached', timeout: 20_000 });
        const library = page.getByRole('complementary', { name: 'Kitvei Hakodesh Library' });
        assert.equal(await library.isVisible(), true);
        assert.equal(await editor.isVisible(), true);
        const libraryBounds = await library.boundingBox();
        const editorBounds = await editor.boundingBox();
        assert.ok(editorBounds.x + editorBounds.width <= libraryBounds.x ||
          libraryBounds.x + libraryBounds.width <= editorBounds.x, 'Library should sit beside the manuscript.');
        await page.getByRole('button', { name: 'Close Kitvei Hakodesh', exact: true }).click();
      }

      await page.getByRole('button', { name: 'file', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Settings…', exact: true }).click();
      await page.getByRole('combobox', { name: 'Interface direction' }).selectOption('ltr');
      await page.getByRole('combobox', { name: 'Interface language' }).selectOption('he');
      await page.getByRole('dialog', { name: 'הגדרות' }).waitFor();
      assert.equal(await page.locator('html').getAttribute('dir'), 'ltr');
      assert.equal(await editor.getAttribute('dir'), originalDirection);
      await page.getByRole('combobox', { name: 'כיוון הממשק' }).selectOption('rtl');
      await page.getByRole('button', { name: 'סגירת החלון' }).click();
      await checkSelectionFontSize('גודל גופן', '28');
      await checkHeadingAndToolbar({
        style: 'סגנון פסקה', toolbar: 'סרגל עיצוב', more: 'אפשרויות עיצוב נוספות',
        outline: 'מבנה המסמך', title: 'פרק בעברית', direction: 'rtl',
      });

      await app.evaluate(({ dialog }, output) => {
        dialog.showSaveDialog = async (_window, options) => ({
          canceled: false,
          filePath: output + '/manuscript.' + options.filters[0].extensions[0],
        });
      }, root);

      await editor.evaluate((element, html) => {
        element.innerHTML = html;
        element.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }, manuscript);

      const selectFileItem = async (name) => {
        await page.getByRole('button', { name: 'קובץ', exact: true }).click();
        await page.getByRole('menuitem', { name }).click();
      };
      await page.getByRole('button', { name: 'הוספה', exact: true }).click();
      await page.getByRole('menuitem', { name: 'הפקת ספר', exact: true }).click();
      await page.getByRole('menuitem', { name: 'הוספה או עדכון של מפתח מראי מקומות', exact: true }).click();
      assert.equal(await editor.locator('.ktav-source-index p').count(), 1);
      await page.getByRole('button', { name: 'עיצוב', exact: true }).click();
      await page.getByRole('menuitem', { name: 'כיוון וטורים', exact: true }).click();
      await page.getByRole('menuitem', { name: 'שני טורים', exact: true }).click();
      await selectFileItem('גיבוי וארכיון');
      await page.getByRole('menuitem', { name: 'יצירת גיבוי', exact: true }).click();
      await page.getByText('נוצר גיבוי.', { exact: true }).waitFor();
      const backups = await page.evaluate(() => window.ktavElectron.loadBackups());
      assert.equal(backups[0].columns, 2);
      assert.equal(backups[0].direction, 'rtl');
      assert.match(backups[0].contentHtml, /ktav-source-index/);

      await selectFileItem('שמירת סביבת העבודה');
      await page.getByText('סביבת העבודה נשמרה במחשב.', { exact:true }).waitFor();

      await selectFileItem('ייצוא');
      await page.getByRole('menuitem', { name: 'ייצוא ל־PDF…', exact: true }).click();
      await page.getByText('יוצא manuscript.pdf', { exact: true }).waitFor({ timeout: 30_000 });
      const pdf = await PDFDocument.load(await fs.readFile(path.join(root, 'manuscript.pdf')));
      assert.equal(pdf.getPageCount(), 3, 'The source index should start after the two body pages.');

      await editor.evaluate((element) => {
        element.focus();
        element.ownerDocument.getSelection().collapse(element.querySelector('p').firstChild, 0);
      });
      await page.getByRole('combobox', { name: 'גודל גופן', exact: true }).selectOption('18');
      await page.getByRole('button', { name: 'שמירה או ייצוא של מסמך Word (.docx)', exact:false }).click();
      await page.getByText('נשמר manuscript.docx', { exact: true }).waitFor();
      const docx = await JSZip.loadAsync(await fs.readFile(path.join(root, 'manuscript.docx')));
      const body = await docx.file('word/document.xml').async('string');
      assert.match(body, /PAGEREF ktav_src_1/);
      assert.match(body, /<w:bidi/);
      assert.match(body, /<w:cols w:num="2"/);
      const styles = await docx.file('word/styles.xml').async('string');
      assert.match(styles, /<w:docDefaults>[\s\S]*?<w:sz w:val="36"\/><w:szCs w:val="36"\/>/);
      await selectFileItem('ייצוא');
      await page.getByRole('menuitem', { name: 'ייצוא לקובץ HTML עצמאי…', exact: true }).click();
      await page.getByText('יוצא manuscript.html', { exact: true }).waitFor();
      const exportedHtml = await fs.readFile(path.join(root, 'manuscript.html'), 'utf8');
      assert.match(exportedHtml, /body \{[^}]*font-size: 18pt/);

      await selectFileItem('ייצוא');
      await page.getByRole('menuitem', { name: 'ייצוא לטקסט פשוט (.txt)…', exact: true }).click();
      await page.getByText('יוצא manuscript.txt', { exact: true }).waitFor();
      const exportedText = await fs.readFile(path.join(root, 'manuscript.txt'), 'utf8');
      assert.match(exportedText, /Second page/);

      const afterExportMarker = 'New edit after exporting a copy';
      await editor.evaluate((element, text) => {
        const paragraph = element.ownerDocument.createElement('p');
        paragraph.textContent = text;
        element.querySelector('p').after(paragraph);
        element.focus();
        element.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }, afterExportMarker);
      await page.keyboard.press('Control+s');
      await page.getByText('נשמר manuscript.docx', { exact: true }).waitFor();
      const resavedDocx = await JSZip.loadAsync(await fs.readFile(path.join(root, 'manuscript.docx')));
      assert.match(await resavedDocx.file('word/document.xml').async('string'), /New edit after exporting a copy/);
      assert.equal(await fs.readFile(path.join(root, 'manuscript.html'), 'utf8'), exportedHtml);
      assert.equal(await fs.readFile(path.join(root, 'manuscript.txt'), 'utf8'), exportedText);
      await page.keyboard.press('Control+n');
      const draftText = 'Draft with unsaved changes טיוטה';
      await editor.fill(draftText);
      const tabs = page.getByRole('group', { name: 'לשוניות מסמכים' });
      const draftTab = tabs.locator('button[aria-pressed="true"]');
      await draftTab.focus();
      // In the RTL interface, the previous tab is visually to the right.
      await page.keyboard.press('ArrowRight');
      await editor.getByText('Second page', { exact: false }).waitFor();
      await page.keyboard.press('ArrowLeft');
      await editor.getByText(draftText, { exact: true }).waitFor();
      await page.keyboard.press('F2');
      const renameField = tabs.getByRole('textbox', { name: 'שם המסמך' });
      await renameField.fill('Canceled rename');
      await page.keyboard.press('Escape');
      assert.equal(await tabs.getByRole('button', { name: 'Canceled rename', exact: true }).count(), 0);
      await draftTab.focus();
      await page.keyboard.press('F2');
      await renameField.fill('טיוטת בדיקה');
      await page.keyboard.press('Enter');
      const renamedTab = tabs.getByRole('button', { name: 'טיוטת בדיקה', exact: true });
      await page.waitForFunction(() => document.activeElement?.textContent === 'טיוטת בדיקה');
      assert.equal(await renamedTab.getAttribute('aria-pressed'), 'true');
      const closeDraft = tabs.getByRole('button', { name: 'סגירת טיוטת בדיקה', exact: true });
      await page.keyboard.press('Tab');
      assert.equal(await closeDraft.evaluate((button) => button === document.activeElement), true);
      await page.keyboard.press('Enter');
      const closeDialog = page.getByRole('dialog', { name: 'לשמור שינויים לפני הסגירה?' });
      const keepEditing = closeDialog.getByRole('button', { name: 'המשך עריכה' });
      assert.equal(await keepEditing.evaluate((button) => button === document.activeElement), true);
      await keepEditing.click();
      assert.equal(await editor.innerText(), draftText);

      await app.evaluate(({ dialog }) => {
        dialog.showSaveDialog = async () => ({ canceled: true });
      });
      await closeDraft.click();
      const saveAndClose = closeDialog.getByRole('button', { name: 'שמירה וסגירה' });
      await saveAndClose.click();
      await saveAndClose.waitFor();
      assert.equal(await saveAndClose.isEnabled(), true);
      assert.equal(await editor.innerText(), draftText);
      await app.evaluate(({ dialog }, output) => {
        dialog.showSaveDialog = async (_window, options) => ({
          canceled: false,
          filePath: output + '/draft.' + options.filters[0].extensions[0],
        });
      }, root);
      await saveAndClose.click();
      await page.getByText('נשמר draft.ktav', { exact: true }).waitFor();
      await editor.getByText('Second page', { exact: false }).waitFor();
      assert.match(await fs.readFile(path.join(root, 'draft.ktav'), 'utf8'), /Draft with unsaved changes טיוטה/);

      await app.evaluate(({ dialog }, filename) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filename] });
        dialog.showSaveDialog = async () => { throw new Error('An existing Ktav file should save directly.'); };
      }, path.join(root, 'draft.ktav'));
      await page.keyboard.press('Control+o');
      await page.getByText('נפתח draft.ktav', { exact: true }).waitFor();
      const editedDraft = 'Edited native Ktav draft טיוטה';
      await editor.fill(editedDraft);
      await closeDraft.click();
      await saveAndClose.click();
      await page.getByText('נשמר draft.ktav', { exact: true }).waitFor();
      await editor.getByText('Second page', { exact: false }).waitFor();
      assert.match(await fs.readFile(path.join(root, 'draft.ktav'), 'utf8'), /Edited native Ktav draft טיוטה/);
      assert.deepEqual(errors, []);
    });

    await withDesktop(profile, async (page) => {
      const editor = page.locator('.ktav-editor');
      await editor.getByText('Second page', { exact: false }).waitFor();
      assert.equal(await editor.getAttribute('dir'), 'rtl');
      assert.equal(await editor.evaluate((element) => getComputedStyle(element).columnCount), '2');
      assert.equal(await editor.locator('.ktav-source-index p').innerText(), 'ברכות ב ע״א');
    });
    console.log('Ktav desktop smoke test passed.');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

const task = binary === '--install-only'
  ? installPackage(launchMode, installDirectory)
  : seedUpgrade ? seedPreviousWorkspace() : run();
task.catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
