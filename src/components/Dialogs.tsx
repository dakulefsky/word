import { compileSeferChapters } from '../services/seferProduction';
import { useUiText, normalizeUiLanguage, translateUi, UiLanguageContext } from '../services/uiLanguage';
import { KtavBrand } from './KtavBrand';
import { GUIDE_SECTION_LABELS, GUIDE_TOPICS, type GuideSection } from './userGuideTopics';
import React, { useContext, useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Play, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  ArchiveEntry,
  DocDirection,
  KtavDocument,
  KtavMacro,
  MarginPreset,
  PageSize,
  QuickClip,
  WorkspaceSettings,
  UiLanguage,
  OtzariaBridgeInfo,
} from '../types/ktav';
import {
  DOCUMENT_TEMPLATES,
  FONT_SIZES_PT,
  LINE_HEIGHT_OPTIONS,
} from '../services/defaults';
import { KtavHost } from '../services/hostAdapter';
import { getDictionaryStatus } from '../services/spellService';
import { FontPicker } from './FontPicker';

/* ── Shared Modal Frame ── */
const ModalFrame: React.FC<{
  title: string;
  onClose: () => void;
  widthClass?: string;
  children: React.ReactNode;
}> = ({ title, onClose, widthClass = 'max-w-lg', children }) => {
  const t = useUiText();
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
  <div
    className="ktav-no-print fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={`w-full ${widthClass} bg-surface border border-line rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[85vh]`}
    >
      <div className="h-11 px-4 border-b border-line flex items-center justify-between shrink-0">
        <h3 id={titleId} className="text-[13.5px] font-semibold text-ink">{t(title)}</h3>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle"
          aria-label={t("Close dialog")}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 overflow-y-auto text-[12.5px] text-ink space-y-4">{children}</div>
    </div>
  </div>
  );
};

export function LanguageSettingsDialog({ language, direction, onChange, onDirectionChange, onClose }: {
  language: UiLanguage;
  direction: DocDirection;
  onDirectionChange: (direction: DocDirection) => void;
  onChange: (language: UiLanguage) => void;
  onClose: () => void;
}) {
  const t = useUiText();
  return (
    <ModalFrame title="Settings" onClose={onClose} widthClass="max-w-sm">
      <label className="grid gap-1.5">
        <span className="font-medium text-ink">{t('Interface language')}</span>
        <select
          value={language}
          onChange={(event) => onChange(normalizeUiLanguage(event.currentTarget.value))}
          className="h-9 px-2 bg-surface-subtle border border-line rounded"
        >
          <option value="he" lang="he">עברית</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className="font-medium text-ink">{t('Interface direction')}</span>
        <select
          value={direction}
          onChange={(event) => onDirectionChange(event.currentTarget.value === 'ltr' ? 'ltr' : 'rtl')}
          className="h-9 px-2 bg-surface-subtle border border-line rounded"
        >
          <option value="rtl">{t('Right to left')}</option>
          <option value="ltr">{t('Left to right')}</option>
        </select>
      </label>
      <p className="text-muted">{t('Document direction is set separately in each document.')}</p>
    </ModalFrame>
  );
}

/* ── Otzaria Local Connection ── */
export const OtzariaConnectDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const t = useUiText();
  const [info, setInfo] = useState<OtzariaBridgeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = async () => {
    setBusy(true);
    try {
      setInfo(await KtavHost.getOtzariaBridgeInfo());
    } catch {
      setMessage('Could not read the local connection status.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const reset = async () => {
    setBusy(true);
    setMessage('');
    try {
      setInfo(await KtavHost.resetOtzariaBridge());
      setMessage('A new one-time pairing code was created. Pair Otzaria again.');
    } catch {
      setMessage('Could not reset the connection.');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!info?.pairingCode) return;
    try {
      await navigator.clipboard.writeText(info.pairingCode);
      setMessage('Pairing code copied.');
    } catch {
      setMessage('Select and copy the code manually.');
    }
  };

  return (
    <ModalFrame title="Connect to Otzaria" onClose={onClose} widthClass="max-w-md">
      <p className="text-muted leading-relaxed">
        Connect Ktav to Otzaria on this computer. Select a passage in an Otzaria book,
        right-click, and choose <b>שלח לכתב</b> to insert the text and its source into
        your open Ktav document.
      </p>
      <div className="rounded-md border border-line bg-surface-subtle p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-medium">{t("Local bridge")}</span>
          <span className={info?.available ? 'text-success' : 'text-danger'}>
            {busy ? 'Checking…' : info?.available ? 'Running' : 'Not available'}
          </span>
        </div>
        <div className="text-muted">Address: 127.0.0.1:{info?.port || 43127}</div>
        {info?.paired ? (
          <div className="font-medium text-success">{t("Otzaria is paired with this Ktav installation.")}</div>
        ) : info?.pairingCode ? (
          <>
            <div className="text-muted">{t("Enter this one-time code in the Ktav Bridge tab inside Otzaria:")}</div>
            <div className="flex items-center gap-2">
              <div className="font-mono text-2xl tracking-[0.3em] bg-surface border border-line rounded px-3 py-2 flex-1 text-center">
                {info.pairingCode}
              </div>
              <button type="button" onClick={copyCode} className="h-9 px-3 rounded border border-line hover:bg-surface">
                {t("Copy")}
              </button>
            </div>
          </>
        ) : (
          <div className="text-muted">{t("Pairing code is not available. Check that the desktop bridge is running.")}</div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => void refresh()} disabled={busy} className="h-8 px-3 rounded border border-line hover:bg-surface-subtle">
          {t("Refresh")}
        </button>
        <button type="button" onClick={() => void reset()} disabled={busy || !info?.available} className="h-8 px-3 rounded border border-line hover:bg-surface-subtle">
          {t("Reset pairing")}
        </button>
      </div>
      {message && <p role="status" className="text-muted">{message}</p>}
      <div className="border-t border-line pt-3 space-y-1 text-[11.5px] text-muted">
        <p>1. Open Ktav Bridge in Otzaria.</p>
        <p>2. Enter the six-digit code above once.</p>
        <p>3. In Otzaria, select text and use the right-click action “שלח לכתב”.</p>
        <p>{t("The connection stays on 127.0.0.1. No cloud service or internet access is used.")}</p>
      </div>
    </ModalFrame>
  );
};

/* ── Floating Find & Replace Bar ── */
export const FindReplaceBar: React.FC<{
  showReplace: boolean;
  query: string;
  replacement: string;
  caseSensitive: boolean;
  regexMode: boolean;
  error: string | null;
  matchCount: number;
  activeMatch: number;
  onQueryChange: (q: string) => void;
  onReplacementChange: (r: string) => void;
  onToggleCase: () => void;
  onToggleRegex: () => void;
  onToggleReplace: () => void;
  onPrev: () => void;
  onNext: () => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}> = (p) => {
  const t = useUiText();
  return (
  <div className="ktav-no-print fixed top-22 end-6 z-40 w-96 bg-surface border border-line rounded-md shadow-lg p-2.5 space-y-2 text-[12px]">
    <div className="flex items-center gap-1.5">
      <input
        type="text"
        value={p.query}
        onChange={(e) => p.onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) p.onPrev();
            else p.onNext();
          } else if (e.key === 'Escape') {
            p.onClose();
          }
        }}
        placeholder={t("Find in document…")}
        dir="auto"
        autoFocus
        className="flex-1 min-w-0 h-7 px-2 bg-surface-subtle border border-line rounded text-ink"
      />
      <span className="text-[11px] text-muted tabular-nums whitespace-nowrap px-1">
        {p.matchCount > 0 ? `${p.activeMatch + 1}/${p.matchCount}` : '0'}
      </span>
      <button
        type="button"
        onClick={p.onToggleCase}
        className={`w-6 h-7 rounded text-[11px] font-semibold border ${
          p.caseSensitive
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-transparent text-muted hover:bg-surface-subtle'
        }`}
        title={t("Match case")}
      >
        Aa
      </button>
      <button
        type="button"
        onClick={p.onToggleRegex}
        className={`w-7 h-7 rounded text-[11px] font-semibold border ${
          p.regexMode
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-transparent text-muted hover:bg-surface-subtle'
        }`}
        title={t("Use regular expressions")}
        aria-pressed={p.regexMode}
      >
        .*
      </button>
      <button
        type="button"
        onClick={p.onPrev}
        disabled={p.matchCount === 0}
        className="w-6 h-7 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-35"
        title={t("Previous match (Shift+Enter)")}
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={p.onNext}
        disabled={p.matchCount === 0}
        className="w-6 h-7 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-35"
        title={t("Next match (Enter)")}
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={p.onClose}
        className="w-6 h-7 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle"
        title={t("Close (Esc)")}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>

    {p.error ? (
      <div role="alert" className="text-[11px] text-danger px-1">
        {t(p.error)}
      </div>
    ) : p.regexMode ? (
      <div className="text-[10.5px] text-muted px-1">
        Regex enabled · use patterns such as <code>\bword\b</code> or <code>foo|bar</code>
      </div>
    ) : null}

    {p.showReplace ? (
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={p.replacement}
          onChange={(e) => p.onReplacementChange(e.target.value)}
          placeholder={t("Replace with…")}
          dir="auto"
          className="flex-1 min-w-0 h-7 px-2 bg-surface-subtle border border-line rounded text-ink"
        />
        <button
          type="button"
          onClick={p.onReplaceOne}
          disabled={p.matchCount === 0}
          className="px-2 h-7 rounded border border-line text-ink hover:bg-surface-subtle disabled:opacity-35 whitespace-nowrap"
        >
          {t("Replace")}
        </button>
        <button
          type="button"
          onClick={p.onReplaceAll}
          disabled={p.matchCount === 0}
          className="px-2 h-7 rounded bg-accent hover:bg-accent-hover text-white disabled:opacity-35 whitespace-nowrap"
        >
          {t("All")}
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={p.onToggleReplace}
        className="text-[11px] text-accent hover:underline"
      >
        {t("Show Replace")}
      </button>
    )}
  </div>
  );
};

/* ── Templates Modal ── */
export const TemplatesDialog: React.FC<{
  onSelect: (title: string, html: string, direction: DocDirection) => void;
  onClose: () => void;
}> = ({ onSelect, onClose }) => {
  const t = useUiText();
  const isHebrew = useContext(UiLanguageContext) === 'he';
  return (
  <ModalFrame title="New Document from Template" onClose={onClose} widthClass="max-w-xl">
    <p className="text-muted text-[12px]">
      {t("Select a scholarly Hebrew or bilingual template to open in a new tab.")}
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {DOCUMENT_TEMPLATES.map((tpl) => (
        <button
          key={tpl.id}
          type="button"
          onClick={() => {
            onSelect(tpl.hebrewName, tpl.buildHtml(), tpl.direction);
            onClose();
          }}
          className="text-start p-3 rounded border border-line bg-surface-subtle hover:border-accent transition-colors space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-ink">{isHebrew ? tpl.hebrewName : tpl.name}</span>
            {!isHebrew && <span dir="rtl" className="text-[12px] text-accent font-medium">{tpl.hebrewName}</span>}
          </div>
          <p className="text-[11.5px] text-muted leading-relaxed">{t(tpl.description)}</p>
        </button>
      ))}
    </div>
  </ModalFrame>
  );
};

/* ── Insert Table Modal ── */
export const TableDialog: React.FC<{
  defaultDir: DocDirection;
  onInsert: (rows: number, cols: number, headerRow: boolean, dir: DocDirection) => void;
  onClose: () => void;
}> = ({ defaultDir, onInsert, onClose }) => {
  const t = useUiText();
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [headerRow, setHeaderRow] = useState(true);
  const [dir, setDir] = useState<DocDirection>(defaultDir);

  return (
    <ModalFrame title="Insert Table" onClose={onClose} widthClass="max-w-sm">
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Rows")}</span>
          <input
            type="number"
            min={1}
            max={30}
            value={rows}
            onChange={(e) => setRows(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded tabular-nums"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Columns")}</span>
          <input
            type="number"
            min={1}
            max={12}
            value={cols}
            onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded tabular-nums"
          />
        </label>
      </div>
      <div className="flex items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={headerRow}
            onChange={(e) => setHeaderRow(e.target.checked)}
          />
          <span>{t("Include header row")}</span>
        </label>
        <select
          value={dir}
          onChange={(e) => setDir(e.target.value as DocDirection)}
          className="h-8 px-2 bg-surface-subtle border border-line rounded text-[12px]"
        >
          <option value="rtl">{t("RTL (Hebrew)")}</option>
          <option value="ltr">{t("LTR (English)")}</option>
        </select>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-line">
        <button
          type="button"
          onClick={onClose}
          className="px-3 h-8 rounded border border-line text-muted hover:text-ink"
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          onClick={() => {
            onInsert(rows, cols, headerRow, dir);
            onClose();
          }}
          className="px-3 h-8 rounded bg-accent hover:bg-accent-hover text-white font-medium"
        >
          {t("Insert Table")}
        </button>
      </div>
    </ModalFrame>
  );
};

/* ── Insert Link / Cross-Document Reference Modal ── */
export const LinkDialog: React.FC<{
  openDocs: KtavDocument[];
  onInsertUrl: (url: string, label: string) => void;
  onInsertDocRef: (docId: string, label: string) => void;
  onClose: () => void;
}> = ({ openDocs, onInsertUrl, onInsertDocRef, onClose }) => {
  const t = useUiText();
  const [mode, setMode] = useState<'url' | 'doc'>('doc');
  const [url, setUrl] = useState('https://');
  const [label, setLabel] = useState('');
  const [targetDocId, setTargetDocId] = useState(openDocs[0]?.id || '');

  return (
    <ModalFrame title="Insert Link or Cross-Reference" onClose={onClose} widthClass="max-w-md">
      <div className="flex gap-1 p-1 bg-surface-subtle rounded border border-line">
        <button
          type="button"
          onClick={() => setMode('doc')}
          className={`flex-1 py-1 text-[12px] rounded ${
            mode === 'doc' ? 'bg-surface text-ink font-medium shadow-xs' : 'text-muted'
          }`}
        >
          {t("Local Document Reference")}
        </button>
        <button
          type="button"
          onClick={() => setMode('url')}
          className={`flex-1 py-1 text-[12px] rounded ${
            mode === 'url' ? 'bg-surface text-ink font-medium shadow-xs' : 'text-muted'
          }`}
        >
          {t("External URL")}
        </button>
      </div>

      {mode === 'doc' ? (
        <label className="space-y-1 block">
          <span className="text-[11.5px] text-muted block">{t("Target Open Document")}</span>
          <select
            value={targetDocId}
            onChange={(e) => setTargetDocId(e.target.value)}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          >
            {openDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="space-y-1 block">
          <span className="text-[11.5px] text-muted block">{t("URL")}</span>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.org"
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          />
        </label>
      )}

      <label className="space-y-1 block">
        <span className="text-[11.5px] text-muted block">{t("Display Text (optional)")}</span>
        <input
          type="text"
          value={label}
          dir="auto"
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("Uses selected text or target title…")}
          className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
        />
      </label>

      <div className="flex justify-end gap-2 pt-2 border-t border-line">
        <button
          type="button"
          onClick={onClose}
          className="px-3 h-8 rounded border border-line text-muted hover:text-ink"
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (mode === 'doc' && targetDocId) {
              const target = openDocs.find((d) => d.id === targetDocId);
              onInsertDocRef(targetDocId, label.trim() || target?.title || 'Reference');
            } else if (url.trim() && /^https?:\/\//i.test(url.trim())) {
              onInsertUrl(url.trim(), label.trim() || url.trim());
            }
            onClose();
          }}
          className="px-3 h-8 rounded bg-accent hover:bg-accent-hover text-white font-medium"
        >
          {t("Insert")}
        </button>
      </div>
    </ModalFrame>
  );
};

/* ── Page Setup, Paragraph & Defaults Modal ── */
export const PageSetupDialog: React.FC<{
  doc: KtavDocument;
  settings: WorkspaceSettings;
  onApply: (
    docPatch: Partial<Pick<KtavDocument, 'pageSize' | 'margins' | 'pageBorder' | 'direction'>>,
    settingsPatch: Partial<WorkspaceSettings>
  ) => void;
  onClose: () => void;
}> = ({ doc, settings, onApply, onClose }) => {
  const t = useUiText();
  const [pageSize, setPageSize] = useState<PageSize>(doc.pageSize);
  const [margins, setMargins] = useState<MarginPreset>(doc.margins);
  const [pageBorder, setPageBorder] = useState(doc.pageBorder);
  const [direction, setDirection] = useState<DocDirection>(doc.direction);
  const [defaultFont, setDefaultFont] = useState(settings.defaultFont);
  const [defaultFontSizePt, setDefaultFontSizePt] = useState(settings.defaultFontSizePt);
  const [defaultLineHeight, setDefaultLineHeight] = useState(settings.defaultLineHeight);
  const [authorName, setAuthorName] = useState(settings.authorName);

  return (
    <ModalFrame title="Page Setup & Editor Defaults" onClose={onClose} widthClass="max-w-md">
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Page Size")}</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value as PageSize)}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          >
            <option value="A4">{t("A4 (210 × 297 mm)")}</option>
            <option value="Letter">{t("US Letter (8.5 × 11 in)")}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Margins")}</span>
          <select
            value={margins}
            onChange={(e) => setMargins(e.target.value as MarginPreset)}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          >
            <option value="normal">{t("Normal (20 mm)")}</option>
            <option value="narrow">{t("Narrow (12.7 mm)")}</option>
            <option value="wide">{t("Wide (31.7 mm)")}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Document Direction")}</span>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as DocDirection)}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          >
            <option value="rtl">{t("Right-to-Left (Hebrew)")}</option>
            <option value="ltr">{t("Left-to-Right (English)")}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Default Line Spacing")}</span>
          <select
            value={defaultLineHeight}
            onChange={(e) => setDefaultLineHeight(Number(e.target.value))}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
          >
            {LINE_HEIGHT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="inline-flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={pageBorder}
          onChange={(e) => setPageBorder(e.target.checked)}
        />
        <span>{t("Draw subtle frame border around page")}</span>
      </label>

      <div className="pt-3 border-t border-line grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Default Font")}</span>
          <FontPicker value={defaultFont} onChange={setDefaultFont} compact={false} />
        </div>
        <label className="space-y-1">
          <span className="text-[11.5px] text-muted block">{t("Default Size (pt)")}</span>
          <select
            value={defaultFontSizePt}
            onChange={(e) => setDefaultFontSizePt(Number(e.target.value))}
            className="w-full h-8 px-2 bg-surface-subtle border border-line rounded tabular-nums"
          >
            {FONT_SIZES_PT.map((s) => (
              <option key={s} value={s}>
                {s} pt
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="space-y-1 block">
        <span className="text-[11.5px] text-muted block">{t("Author Name (for comments)")}</span>
        <input
          type="text"
          value={authorName}
          dir="auto"
          onChange={(e) => setAuthorName(e.target.value)}
          className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
        />
      </label>

      <div className="flex justify-end gap-2 pt-2 border-t border-line">
        <button
          type="button"
          onClick={onClose}
          className="px-3 h-8 rounded border border-line text-muted hover:text-ink"
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          onClick={() => {
            onApply(
              { pageSize, margins, pageBorder, direction },
              { defaultFont, defaultFontSizePt, defaultLineHeight, authorName: authorName.trim() || 'Author' }
            );
            onClose();
          }}
          className="px-3 h-8 rounded bg-accent hover:bg-accent-hover text-white font-medium"
        >
          {t("Apply")}
        </button>
      </div>
    </ModalFrame>
  );
};

/* ── Macros & Keyboard Shortcuts Modal ── */
export const MacrosDialog: React.FC<{
  macros: KtavMacro[];
  keybindings: Record<string, string>;
  isRecording: boolean;
  onToggleRecord: () => void;
  onRunMacro: (macro: KtavMacro) => void;
  onDeleteMacro: (id: string) => void;
  onAddTextMacro: (name: string, lines: string) => void;
  onClose: () => void;
}> = (p) => {
  const t = useUiText();
  const [tab, setTab] = useState<'macros' | 'shortcuts'>('macros');
  const [name, setName] = useState('');
  const [script, setScript] = useState('');

  return (
    <ModalFrame title="Macros & Keyboard Shortcuts" onClose={p.onClose} widthClass="max-w-lg">
      <div className="flex gap-1 p-1 bg-surface-subtle rounded border border-line">
        <button
          type="button"
          onClick={() => setTab('macros')}
          className={`flex-1 py-1 text-[12px] rounded ${
            tab === 'macros' ? 'bg-surface text-ink font-medium shadow-xs' : 'text-muted'
          }`}
        >
          {t("Macros")} ({p.macros.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('shortcuts')}
          className={`flex-1 py-1 text-[12px] rounded ${
            tab === 'shortcuts' ? 'bg-surface text-ink font-medium shadow-xs' : 'text-muted'
          }`}
        >
          {t("Keyboard Shortcuts")}
        </button>
      </div>

      {tab === 'macros' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-muted">
              {t("Record live editing steps or define a reusable script.")}
            </span>
            <button
              type="button"
              onClick={() => {
                p.onToggleRecord();
                p.onClose();
              }}
              className={`px-3 h-7 rounded text-[11.5px] font-medium whitespace-nowrap ${
                p.isRecording
                  ? 'bg-danger text-white'
                  : 'border border-line text-ink hover:bg-surface-subtle'
              }`}
            >
              {p.isRecording ? t('Stop Recording') : t('Start Recording')}
            </button>
          </div>

          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {p.macros.map((m) => (
              <div
                key={m.id}
                className="px-3 py-2 rounded border border-line bg-surface-subtle flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-medium text-ink truncate">{m.name}</div>
                  <div className="text-[11px] text-muted tabular-nums">
                    {m.actions.length} {t("steps")}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      p.onRunMacro(m);
                      p.onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px]"
                  >
                    <Play className="w-3 h-3" />
                    <span>{t("Run")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => p.onDeleteMacro(m.id)}
                    className="p-1.5 rounded text-muted hover:text-danger"
                    title={t("Delete macro")}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || !script.trim()) return;
              p.onAddTextMacro(name.trim(), script);
              setName('');
              setScript('');
            }}
            className="pt-3 border-t border-line space-y-2"
          >
            <div className="text-[12px] font-medium text-ink">{t("Create Scripted Macro")}</div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Macro name…")}
              className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
            />
            <textarea
              value={script}
              onChange={(e) => setScript(e.target.value)}
              rows={3}
              placeholder={'One step per line:\nhebrew_date\nseparator\ntext: שאלה:\nh2: תשובה:'}
              className="w-full p-2 bg-surface-subtle border border-line rounded font-mono text-[11.5px]"
            />
            <button
              type="submit"
              className="px-3 h-7 rounded border border-line text-ink hover:bg-surface-subtle text-[11.5px]"
            >
              {t("Save Macro")}
            </button>
          </form>
        </div>
      ) : (
        <div className="divide-y divide-line border border-line rounded max-h-72 overflow-y-auto">
          {Object.entries(p.keybindings).map(([action, chord]) => (
            <div key={action} className="px-3 py-1.5 flex items-center justify-between text-[12px]">
              <span className="capitalize text-ink">
                {action.replace(/([A-Z])/g, ' $1').trim()}
              </span>
              <kbd dir="ltr" className="font-mono text-[11px] text-muted tabular-nums">{chord}</kbd>
            </div>
          ))}
        </div>
      )}
    </ModalFrame>
  );
};

/* ── Quick Clips Modal ── */
export const ClipsDialog: React.FC<{
  clips: QuickClip[];
  onInsert: (text: string) => void;
  onAdd: (label: string, content: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}> = ({ clips, onInsert, onAdd, onDelete, onClose }) => {
  const t = useUiText();
  const [label, setLabel] = useState('');
  const [content, setContent] = useState('');

  return (
    <ModalFrame title="Quick Clips & Torah Phrases" onClose={onClose} widthClass="max-w-md">
      <div className="divide-y divide-line border border-line rounded max-h-56 overflow-y-auto">
        {clips.map((c) => (
          <div key={c.id} className="px-3 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onInsert(c.content);
                onClose();
              }}
              className="flex-1 text-start flex items-center justify-between gap-2 hover:text-accent"
            >
              <span className="text-[11.5px] text-muted">{c.label}</span>
              <span dir="rtl" className="font-medium text-ink">
                {c.content}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(c.id)}
              className="p-1 text-muted hover:text-danger"
              title={t("Delete clip")}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!content.trim()) return;
          onAdd(label.trim() || content.trim().slice(0, 12), content.trim());
          setLabel('');
          setContent('');
        }}
        className="flex gap-2 pt-2 border-t border-line"
      >
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("Label…")}
          className="w-24 h-8 px-2 bg-surface-subtle border border-line rounded"
        />
        <input
          type="text"
          value={content}
          dir="rtl"
          onChange={(e) => setContent(e.target.value)}
          placeholder={t("Text to insert…")}
          className="flex-1 min-w-0 h-8 px-2 bg-surface-subtle border border-line rounded"
        />
        <button
          type="submit"
          className="px-2.5 h-8 rounded bg-accent hover:bg-accent-hover text-white"
          title={t("Add clip")}
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>
    </ModalFrame>
  );
};

/* ── Book Compiler Modal (preserved upstream Book Editor capability) ── */
export const BookCompilerDialog: React.FC<{
  openDocs: KtavDocument[];
  archive: ArchiveEntry[];
  onCompile: (title: string, html: string) => void;
  onClose: () => void;
}> = ({ openDocs, archive, onCompile, onClose }) => {
  const t = useUiText();
  const sources = [
    ...openDocs.map((d) => ({ id: d.id, title: d.title, html: d.contentHtml, kind: 'Open Tab' })),
    ...archive.map((a) => ({ id: a.id, title: a.title, html: a.contentHtml, kind: 'Archive' })),
  ];
  const [selected, setSelected] = useState<string[]>(openDocs.map((d) => d.id));
  const [bookTitle, setBookTitle] = useState('ספר חידושי תורה');
  const [insertBreaks, setInsertBreaks] = useState(true);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <ModalFrame title="Book Compiler (Merge Chapters)" onClose={onClose} widthClass="max-w-md">
      <p className="text-[12px] text-muted">
        {t("Combine multiple open tabs and archived drafts into a single compiled manuscript ready for DOCX export or printing.")}
      </p>
      <label className="space-y-1 block">
        <span className="text-[11.5px] text-muted block">{t("Book Title")}</span>
        <input
          type="text"
          value={bookTitle}
          dir="auto"
          onChange={(e) => setBookTitle(e.target.value)}
          className="w-full h-8 px-2 bg-surface-subtle border border-line rounded"
        />
      </label>
      <div className="max-h-48 overflow-y-auto divide-y divide-line border border-line rounded">
        {sources.map((s) => (
          <label
            key={s.id}
            className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-surface-subtle"
          >
            <span className="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                checked={selected.includes(s.id)}
                onChange={() => toggle(s.id)}
              />
              <span dir="auto" className="truncate text-ink">
                {s.title}
              </span>
            </span>
            <span className="text-[11px] text-muted shrink-0">{s.kind}</span>
          </label>
        ))}
      </div>
      <label className="inline-flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={insertBreaks}
          onChange={(e) => setInsertBreaks(e.target.checked)}
        />
        <span>{t("Insert page break between chapters")}</span>
      </label>
      <div className="flex justify-end gap-2 pt-2 border-t border-line">
        <button
          type="button"
          onClick={onClose}
          className="px-3 h-8 rounded border border-line text-muted hover:text-ink"
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={() => {
            const chapters = sources.filter((source) => selected.includes(source.id));
            const html = compileSeferChapters(document, chapters, insertBreaks);
            onCompile(bookTitle.trim() || t('Compiled Book'), html);
            onClose();
          }}
          className="px-3 h-8 rounded bg-accent hover:bg-accent-hover text-white font-medium disabled:opacity-40"
        >
          {t("Compile Book")}
        </button>
      </div>
    </ModalFrame>
  );
};

export function UserGuideDialog({ onClose, initialSection = 'start' }: {
  onClose: () => void;
  initialSection?: GuideSection;
}) {
  const t = useUiText();
  const [section, setSection] = useState(initialSection);
  const [query, setQuery] = useState('');
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = GUIDE_TOPICS.filter((topic) => {
    if (!words.length) return topic.section === section;
    const terms = [topic.title, ...topic.instructions, GUIDE_SECTION_LABELS[topic.section]];
    const searchable = [...terms, ...terms.map((term) => translateUi('he', term))].join(' ').toLocaleLowerCase();
    return words.every((word) => searchable.includes(word));
  });

  return (
    <ModalFrame title="User Guide" onClose={onClose} widthClass="max-w-2xl">
      <label className="flex items-center gap-2 rounded border border-line bg-surface-subtle px-3 focus-within:border-accent">
        <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          type="search"
          dir="auto"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t('Search the guide')}
          placeholder={t('Search the guide')}
          className="h-9 min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>
      <nav aria-label={t('User Guide')} className="flex flex-wrap gap-1.5">
        {(Object.keys(GUIDE_SECTION_LABELS) as GuideSection[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => { setSection(key); setQuery(''); }}
            aria-pressed={!words.length && section === key}
            className={`rounded-md px-3 py-1.5 text-[12px] font-medium ${!words.length && section === key
              ? 'bg-accent-soft text-accent'
              : 'bg-surface-subtle text-muted hover:text-ink'}`}
          >
            {t(GUIDE_SECTION_LABELS[key])}
          </button>
        ))}
      </nav>
      {visible.length === 0 && <p role="status" className="text-muted">{t('No topics match. Try a shorter search.')}</p>}
      <div className="divide-y divide-line border-t border-line">
        {visible.map((topic) => (
          <section key={topic.title} className="space-y-1.5 py-3 first:pt-3 last:pb-0">
            <h4 className="text-[13px] font-semibold">{t(topic.title)}</h4>
            {topic.instructions.map((instruction) => (
              <p key={instruction} className="leading-relaxed text-muted">{t(instruction)}</p>
            ))}
            {topic.link && (
              <a className="inline-block text-accent underline" href={topic.link.url} target="_blank" rel="noreferrer">
                {t(topic.link.label)}
              </a>
            )}
          </section>
        ))}
      </div>
    </ModalFrame>
  );
}

/* ── About Modal ── */
export const AboutDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const t = useUiText();
  const st = getDictionaryStatus();
  return (
    <ModalFrame title="About Ktav (כתב)" onClose={onClose} widthClass="max-w-md">
      <div className="flex items-center gap-3.5">
        <KtavBrand />
        <span className="text-[12px] text-muted">{KtavHost.getRuntimeLabel()}</span>
      </div>
      <p className="text-[12px] text-muted leading-relaxed">
        {t("Standalone, offline-first word processor for Hebrew, Rabbinic Aramaic, and English scholarly writing. Your documents stay on this computer; update checks contact GitHub Releases only. No telemetry. Selected AGPLv3 components (Kitvei Hakodesh and Hspell) are included with their license notices and corresponding source archives.")}
      </p>
      <div className="p-3 rounded border border-line bg-surface-subtle space-y-1.5 text-[11.5px]">
        <p className="text-muted leading-relaxed">
          {t("Based on Klei Kodesh")} — <a dir="ltr" className="text-accent underline" href="https://kleikodesh.github.io/" target="_blank" rel="noreferrer">https://kleikodesh.github.io/</a>
        </p>
      </div>
      <div className="space-y-1 text-[11.5px] text-muted">
        <div className="font-medium text-ink">{t("Bundled Components & Licenses")}</div>
        <div>· JSZip v3.10.1 (MIT / GPLv3) — OpenXML .docx packaging</div>
        <div>· Mammoth.js (BSD-2-Clause) — .docx import</div>
        <div>
          · English Spell-Check — nspell (MIT) + SCOWL dictionary-en (MIT & BSD){' '}
          {st.englishLoaded ? '· Ready' : ''}
        </div>
        <div>
          · Hebrew Torah Lexicon —{' '}
          <span className="tabular-nums">
            {st.hebrewLoaded ? `${st.hebrewSize.toLocaleString()} entries` : 'loading'}
          </span>{' '}
          + morphological analyzer + optional Hspell 1.4 AGPLv3 Hebrew layer
        </div>
        <div>
          · Rabbinic Aramaic Layer —{' '}
          <span className="tabular-nums">{st.aramaicSize.toLocaleString()} entries</span> (original + public-domain stems)
        </div>
        <div>
          · 17 Offline Fonts — Frank Ruhl Libre, David Libre, Noto Serif Hebrew, Noto Rashi Hebrew, Tinos, Heebo, Assistant, IBM Plex Sans Hebrew, Miriam Libre, Rubik, Alef, Selawik, EB Garamond, Source Serif 4, Lora, Plus Jakarta Sans, DM Sans (SIL OFL 1.1 / MIT)
        </div>
      </div>
    </ModalFrame>
  );
};

/* ── Confirm Close Unsaved Tab Modal ── */
export const ConfirmCloseDialog: React.FC<{
  docTitle: string;
  format: 'docx' | 'ktav';
  needsSaveLocation: boolean;
  onSaveAndClose: () => Promise<void>;
  onDiscardAndClose: () => void;
  onCancel: () => void;
}> = ({ docTitle, format, needsSaveLocation, onSaveAndClose, onDiscardAndClose, onCancel }) => {
  const t = useUiText();
  const [saving, setSaving] = useState(false);
  const cancel = () => {
    if (!saving) onCancel();
  };

  return (
    <ModalFrame title="Save changes before closing?" onClose={cancel} widthClass="max-w-md">
      <div className="space-y-1 text-[12.5px] text-muted leading-relaxed">
        <p><bdi className="break-all font-semibold text-ink">{docTitle}</bdi></p>
        <p>{t('This document has unsaved changes.')}</p>
        {needsSaveLocation && format === 'ktav' && (
          <p>{t('Choose where to save an editable Ktav file.')}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line" aria-busy={saving}>
        <button
          type="button"
          autoFocus
          disabled={saving}
          onClick={cancel}
          className="px-3 min-h-8 rounded border border-line text-muted hover:text-ink disabled:opacity-50"
        >
          {t('Keep Editing')}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onDiscardAndClose}
          className="px-3 min-h-8 rounded border border-line text-danger hover:bg-danger-soft disabled:opacity-50"
        >
          {t('Discard Changes')}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onSaveAndClose();
            } finally {
              setSaving(false);
            }
          }}
          className="px-3 min-h-8 rounded bg-accent hover:bg-accent-hover text-white font-medium disabled:opacity-50"
        >
          {t(saving ? 'Saving…' : 'Save and Close')}
        </button>
      </div>
    </ModalFrame>
  );
};
