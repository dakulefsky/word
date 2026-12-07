import type { KtavDocument, SpellMode } from '../types/ktav';
import { createNewDocument, sanitizeImportedHtml } from '../services/defaults';

const VALID_SPELL_MODES: ReadonlySet<string> = new Set(['auto', 'he', 'arc', 'en', 'off']);

export function clearFindHighlights(container: HTMLElement): void {
  container.querySelectorAll('mark.ktav-find-hl').forEach((m) => {
    const p = m.parentNode;
    if (!p) return;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
  });
  container.normalize();
}

export function getCleanEditorHtml(container: HTMLElement): string {
  const clone = container.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('mark.spell-err, mark.ktav-find-hl').forEach((m) => {
    const p = m.parentNode;
    if (!p) return;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
  });
  clone.querySelectorAll('img.ktav-img-selected').forEach((img) => {
    img.classList.remove('ktav-img-selected');
  });
  return clone.innerHTML || '<p dir="rtl"><br></p>';
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeKtavDocument(doc: KtavDocument, cleanHtml: string): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({ ...doc, contentHtml: cleanHtml, ktavFormatVersion: 2 }, null, 2)
  );
}

export function parseKtavDocument(
  rawText: string,
  fallbackTitle: string,
  filePath: string | null = null
): KtavDocument {
  const rawParsed: unknown = JSON.parse(rawText);
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    throw new Error('Invalid .ktav document format');
  }
  const parsed = rawParsed as Partial<KtavDocument>;
  const spellMode: SpellMode =
    typeof parsed.spellMode === 'string' && VALID_SPELL_MODES.has(parsed.spellMode)
      ? (parsed.spellMode as SpellMode)
      : 'auto';
  const ignoredWords = Array.isArray(parsed.ignoredWords)
    ? parsed.ignoredWords.filter((w): w is string => typeof w === 'string' && w.length > 0)
    : [];
  const contentHtml = sanitizeImportedHtml(parsed.contentHtml || '<p dir="rtl"><br></p>');
  const footnoteIds = Array.from(contentHtml.matchAll(/data-fn="(\d+)"/g), (match) => Number(match[1]))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  const endnoteIds = Array.from(contentHtml.matchAll(/data-en="(\d+)"/g), (match) => Number(match[1]))
    .filter((id) => Number.isSafeInteger(id) && id > 0);

  return createNewDocument({
    title: parsed.title || fallbackTitle,
    filePath,
    contentHtml,
    footnotesCount: footnoteIds.length ? Math.max(...footnoteIds) : 0,
    endnotesCount: endnoteIds.length ? Math.max(...endnoteIds) : 0,
    direction: parsed.direction === 'ltr' ? 'ltr' : 'rtl',
    pageSize: parsed.pageSize === 'Letter' ? 'Letter' : 'A4',
    margins:
      parsed.margins === 'narrow' || parsed.margins === 'wide' ? parsed.margins : 'normal',
    pageBorder: Boolean(parsed.pageBorder),
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((t): t is string => typeof t === 'string')
      : [],
    spellMode,
    ignoredWords,
    dirty: false,
  });
}
