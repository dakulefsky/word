import type { DocumentLayout, KtavDocument, PersistedWorkspace, RecoveryJournal, SpellMode } from '../types/ktav';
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

export function normalizeDocumentLayout(document: Partial<DocumentLayout>): DocumentLayout {
  return {
    direction: document.direction === 'ltr' ? 'ltr' : 'rtl',
    pageSize: document.pageSize === 'Letter' ? 'Letter' : 'A4',
    margins: document.margins === 'narrow' || document.margins === 'wide' ? document.margins : 'normal',
    columns: document.columns === 2 ? 2 : 1,
    pageBorder: document.pageBorder === true,
  };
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
  const rawHtml = typeof parsed.contentHtml === 'string' ? parsed.contentHtml : '';
  const contentHtml = sanitizeImportedHtml(rawHtml || '<p dir="rtl"><br></p>');
  const headerHtml =
    typeof parsed.headerHtml === 'string' ? sanitizeImportedHtml(parsed.headerHtml) : '';
  const safeTitle =
    typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim().slice(0, 240)
      : fallbackTitle;
  const safeScrollTop =
    typeof parsed.scrollTop === 'number' && Number.isFinite(parsed.scrollTop)
      ? Math.max(0, Math.min(10_000_000, parsed.scrollTop))
      : 0;
  const safeCreatedAt =
    typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt) && parsed.createdAt > 0
      ? parsed.createdAt
      : Date.now();
  const safeUpdatedAt =
    typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
      ? parsed.updatedAt
      : safeCreatedAt;
  const footnoteIds = Array.from(contentHtml.matchAll(/data-fn="(\d+)"/g), (match) => Number(match[1]))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  const endnoteIds = Array.from(contentHtml.matchAll(/data-en="(\d+)"/g), (match) => Number(match[1]))
    .filter((id) => Number.isSafeInteger(id) && id > 0);

  return createNewDocument({
    title: safeTitle,
    filePath,
    contentHtml,
    headerHtml,
    footnotesCount: footnoteIds.length ? Math.max(...footnoteIds) : 0,
    endnotesCount: endnoteIds.length ? Math.max(...endnoteIds) : 0,
    ...normalizeDocumentLayout(parsed),
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((t): t is string => typeof t === 'string')
      : [],
    spellMode,
    ignoredWords,
    scrollTop: safeScrollTop,
    protected: parsed.protected === true,
    createdAt: safeCreatedAt,
    updatedAt: safeUpdatedAt,
    dirty: false,
  });
}

/** Compare the persisted document content and layout covered by a file export. */
export function sameExportRevision(current: KtavDocument, original: KtavDocument, exportedHtml: string): boolean {
  return current.contentHtml === exportedHtml &&
    current.title === original.title &&
    current.headerHtml === original.headerHtml &&
    current.direction === original.direction &&
    current.pageSize === original.pageSize &&
    current.margins === original.margins &&
    current.columns === original.columns &&
    current.pageBorder === original.pageBorder &&
    current.updatedAt === original.updatedAt;
}

export function isValidDocumentCollection(value: unknown): value is KtavDocument[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  const ids = new Set<string>();
  return value.every((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const doc = item as Partial<KtavDocument>;
    if (
      typeof doc.id !== 'string' ||
      !doc.id.trim() ||
      typeof doc.title !== 'string' ||
      typeof doc.contentHtml !== 'string' ||
      ids.has(doc.id)
    ) {
      return false;
    }
    ids.add(doc.id);
    return true;
  });
}

/** Offer recovery only if the journal contains a different, plausibly newer workspace. */
export function getRecoveryCandidate(
  saved: PersistedWorkspace | null,
  recovery: RecoveryJournal | null,
): RecoveryJournal | null {
  if (!recovery || recovery.cleanShutdown || !Number.isFinite(recovery.timestamp) ||
      !isValidDocumentCollection(recovery.documents) ||
      !recovery.documents.some((doc) => doc.id === recovery.activeDocId)) return null;
  if (!saved) return recovery;
  if (saved.savedAt !== undefined && saved.savedAt >= recovery.timestamp) return null;
  if (saved.documents.some((doc) => doc.updatedAt > recovery.timestamp)) return null;
  if (saved.activeDocId === recovery.activeDocId &&
      JSON.stringify(saved.documents) === JSON.stringify(recovery.documents)) return null;
  return recovery;
}
