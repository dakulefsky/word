import { useUiText } from '../services/uiLanguage';
import React, { useMemo, useState } from 'react';
import {
  Check,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AramaicStrictness,
  ArchiveEntry,
  BackupSnapshot,
  DocComment,
  DrawerKind,
  HeadingOutlineItem,
  KtavDocument,
  QuickClip,
  SpellIssue,
  SpellMode,
  StickyNote,
} from '../types/ktav';
import { formatTimestamp } from '../services/defaults';
import {
  getDictionaryStatus,
  SPELL_LANG_SHORT,
  SPELL_MODE_LABELS,
} from '../services/spellService';

export interface SideDrawerProps {
  kind: Exclude<DrawerKind, null>;
  activeDoc: KtavDocument;
  allDocs: KtavDocument[];
  outline: HeadingOutlineItem[];
  stickyNotes: StickyNote[];
  comments: DocComment[];
  archive: ArchiveEntry[];
  backups: BackupSnapshot[];
  clips: QuickClip[];
  spellIssues: SpellIssue[];
  isSpellMarked: boolean;
  spellCheckOnType: boolean;
  aramaicStrictness: AramaicStrictness;
  customDictionary: string[];
  onClose: () => void;
  onJumpToHeading: (index: number) => void;
  onInsertToc: () => void;
  onUpdateTags: (tags: string[]) => void;
  onAddNote: (title: string, body: string, color: StickyNote['color']) => void;
  onUpdateNote: (note: StickyNote) => void;
  onDeleteNote: (id: string) => void;
  onAddComment: (text: string) => void;
  onToggleResolveComment: (id: string) => void;
  onDeleteComment: (id: string) => void;
  onSetSpellMode: (mode: SpellMode) => void;
  onToggleAutoSpell: () => void;
  onSetAramaicStrictness: (s: AramaicStrictness) => void;
  onRunSpellCheck: () => void;
  onToggleSpellMarks: () => void;
  onJumpToSpellWord: (cleanWord: string) => void;
  onReplaceSpellWord: (oldWord: string, replacement: string) => void;
  onAddCustomWord: (word: string) => void;
  onRemoveCustomWord: (word: string) => void;
  onIgnoreSpellWord: (word: string) => void;
  onClearIgnoredWords: () => void;
  onSaveToArchive: () => void;
  onRestoreArchive: (entry: ArchiveEntry) => void;
  onDeleteArchive: (id: string) => void;
  onCreateBackup: () => void;
  onRestoreBackup: (snapshot: BackupSnapshot) => void;
  onDeleteBackup: (id: string) => void;
  onSwitchDoc: (id: string) => void;
  onInsertText: (text: string) => void;
}

const TITLES: Record<Exclude<DrawerKind, null>, string> = {
  outline: 'Document Outline',
  notes: 'Sticky Notes',
  comments: 'Comments',
  spellcheck: 'Spell-Check',
  archive: 'Document Archive',
  backups: 'Backups & Recovery',
  search: 'Search Local Library',
};

const NOTE_BG: Record<StickyNote['color'], string> = {
  neutral: 'bg-surface-subtle border-line',
  amber: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60',
  blue: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/60',
  sage: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/60',
};

export const SideDrawer: React.FC<SideDrawerProps> = (props) => {
  const t = useUiText();
  const { kind, activeDoc } = props;
  const [tagInput, setTagInput] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteColor, setNoteColor] = useState<StickyNote['color']>('amber');
  const [commentText, setCommentText] = useState('');
  const [newDictWord, setNewDictWord] = useState('');
  const [archiveQuery, setArchiveQuery] = useState('');
  const [libQuery, setLibQuery] = useState('');

  const docComments = useMemo(
    () => props.comments.filter((c) => c.docId === activeDoc.id),
    [props.comments, activeDoc.id]
  );

  const filteredArchive = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return props.archive;
    return props.archive.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)) ||
        a.contentHtml.replace(/<[^>]+>/g, ' ').toLowerCase().includes(q)
    );
  }, [props.archive, archiveQuery]);

  const sortedNotes = useMemo(
    () =>
      [...props.stickyNotes].sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
      ),
    [props.stickyNotes]
  );

  const libraryMatches = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{
      id: string;
      source: 'Open Tab' | 'Archive' | 'Sticky Note' | 'Quick Clip';
      title: string;
      snippet: string;
      onOpen: () => void;
    }> = [];

    const extractSnippet = (plain: string) => {
      const idx = plain.toLowerCase().indexOf(q);
      if (idx < 0) return plain.slice(0, 110);
      const start = Math.max(0, idx - 32);
      const end = Math.min(plain.length, idx + q.length + 68);
      return (start > 0 ? '…' : '') + plain.slice(start, end) + (end < plain.length ? '…' : '');
    };

    props.allDocs.forEach((d) => {
      const plain = d.contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (d.title.toLowerCase().includes(q) || plain.toLowerCase().includes(q)) {
        results.push({
          id: `doc-${d.id}`,
          source: 'Open Tab',
          title: d.title,
          snippet: extractSnippet(plain),
          onOpen: () => props.onSwitchDoc(d.id),
        });
      }
    });

    props.archive.forEach((a) => {
      const plain = a.contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (a.title.toLowerCase().includes(q) || plain.toLowerCase().includes(q)) {
        results.push({
          id: `arc-${a.id}`,
          source: 'Archive',
          title: a.title,
          snippet: extractSnippet(plain),
          onOpen: () => props.onRestoreArchive(a),
        });
      }
    });

    props.stickyNotes.forEach((n) => {
      if (n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)) {
        results.push({
          id: `note-${n.id}`,
          source: 'Sticky Note',
          title: n.title || 'Untitled Note',
          snippet: extractSnippet(n.body),
          onOpen: () => props.onInsertText(n.body),
        });
      }
    });

    props.clips.forEach((c) => {
      if (c.label.toLowerCase().includes(q) || c.content.toLowerCase().includes(q)) {
        results.push({
          id: `clip-${c.id}`,
          source: 'Quick Clip',
          title: c.label,
          snippet: c.content,
          onOpen: () => props.onInsertText(c.content),
        });
      }
    });

    return results.slice(0, 40);
  }, [libQuery, props]);

  const dictStatus = getDictionaryStatus();
  const docSpellMode: SpellMode = activeDoc.spellMode || 'auto';
  const ignoredCount = activeDoc.ignoredWords?.length || 0;

  return (
    <aside className="ktav-no-print w-72 shrink-0 bg-surface border-e border-line flex flex-col h-full overflow-hidden">
      <div className="h-10 px-3 border-b border-line flex items-center justify-between shrink-0">
        <h2 className="text-[12.5px] font-semibold text-ink tracking-tight">{t(TITLES[kind])}</h2>
        <button
          type="button"
          onClick={props.onClose}
          className="w-6 h-6 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle"
          aria-label={t("Close panel")}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-[12.5px]">
        {/* ══ OUTLINE ══ */}
        {kind === 'outline' && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-muted tabular-nums">
                {props.outline.length} {t(props.outline.length === 1 ? 'heading' : 'headings')}
              </span>
              <button
                type="button"
                onClick={props.onInsertToc}
                className="text-[11.5px] text-accent hover:underline"
              >
                {t("Insert TOC")}
              </button>
            </div>

            {props.outline.length === 0 ? (
              <p className="text-muted text-[12px] leading-relaxed">
                {t("No headings yet. Apply Heading 1, 2, or 3 from the top bar to build a clickable outline.")}
              </p>
            ) : (
              <nav className="space-y-0.5">
                {props.outline.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => props.onJumpToHeading(h.index)}
                    dir="auto"
                    className="w-full text-start px-2 py-1.5 rounded hover:bg-surface-subtle text-ink transition-colors truncate block"
                    style={{
                      paddingInlineStart: `${(h.level - 1) * 12 + 8}px`,
                      fontWeight: h.level === 1 ? 600 : 400,
                      fontSize: h.level === 1 ? '12.5px' : '12px',
                    }}
                    title={h.text}
                  >
                    {h.text}
                  </button>
                ))}
              </nav>
            )}

            <div className="pt-3 border-t border-line space-y-2">
              <div className="text-[11.5px] font-medium text-ink">{t("Document Tags")}</div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = tagInput.trim();
                  if (!clean || activeDoc.tags.includes(clean)) return;
                  props.onUpdateTags([...activeDoc.tags, clean]);
                  setTagInput('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder={t("Add tag (e.g. ברכות)…")}
                  dir="auto"
                  className="flex-1 min-w-0 h-7 px-2 text-[12px] bg-surface-subtle border border-line rounded text-ink"
                />
                <button
                  type="submit"
                  className="px-2 h-7 rounded border border-line text-muted hover:text-ink hover:bg-surface-subtle"
                  title={t("Add tag")}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
              {activeDoc.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
                  {activeDoc.tags.map((t, i) => (
                    <span key={t} className="inline-flex items-center gap-1">
                      {i > 0 && <span aria-hidden="true">·</span>}
                      <span dir="auto" className="text-ink">
                        {t}
                      </span>
                      <button
                        type="button"
                        onClick={() => props.onUpdateTags(activeDoc.tags.filter((x) => x !== t))}
                        className="text-muted hover:text-danger"
                        aria-label={`Remove tag ${t}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ══ STICKY NOTES ══ */}
        {kind === 'notes' && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteBody.trim() && !noteTitle.trim()) return;
                props.onAddNote(noteTitle.trim() || 'Note', noteBody.trim(), noteColor);
                setNoteTitle('');
                setNoteBody('');
              }}
              className="space-y-2 pb-3 border-b border-line"
            >
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder={t("Note title…")}
                dir="auto"
                className="w-full h-7 px-2 text-[12px] bg-surface-subtle border border-line rounded text-ink"
              />
              <textarea
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder={t("Write a source reminder or idea…")}
                dir="auto"
                rows={3}
                className="w-full p-2 text-[12px] bg-surface-subtle border border-line rounded text-ink resize-y"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {(['amber', 'blue', 'sage', 'neutral'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNoteColor(c)}
                      className={`w-4 h-4 rounded-sm border ${
                        noteColor === c ? 'ring-2 ring-accent' : ''
                      } ${
                        c === 'amber'
                          ? 'bg-amber-200 border-amber-400'
                          : c === 'blue'
                            ? 'bg-sky-200 border-sky-400'
                            : c === 'sage'
                              ? 'bg-emerald-200 border-emerald-400'
                              : 'bg-slate-200 border-slate-400'
                      }`}
                      title={`Color: ${c}`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-2.5 h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium"
                >
                  {t("Add Note")}
                </button>
              </div>
            </form>

            {sortedNotes.length === 0 ? (
              <p className="text-muted text-[12px]">{t("No sticky notes saved yet.")}</p>
            ) : (
              <div className="space-y-2">
                {sortedNotes.map((n) => (
                  <div key={n.id} className={`p-2.5 rounded border space-y-1.5 ${NOTE_BG[n.color]}`}>
                    <div className="flex items-start justify-between gap-2">
                      <input
                        type="text"
                        value={n.title}
                        dir="auto"
                        onChange={(e) =>
                          props.onUpdateNote({ ...n, title: e.target.value, updatedAt: Date.now() })
                        }
                        className="bg-transparent font-semibold text-[12px] text-ink w-full outline-none"
                      />
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => props.onUpdateNote({ ...n, pinned: !n.pinned })}
                          className={`p-1 rounded hover:bg-black/5 ${
                            n.pinned ? 'text-accent' : 'text-muted'
                          }`}
                          title={n.pinned ? 'Unpin' : 'Pin to top'}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onDeleteNote(n.id)}
                          className="p-1 rounded text-muted hover:text-danger hover:bg-black/5"
                          title={t("Delete note")}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={n.body}
                      dir="auto"
                      rows={2}
                      onChange={(e) =>
                        props.onUpdateNote({ ...n, body: e.target.value, updatedAt: Date.now() })
                      }
                      className="w-full bg-transparent text-[12px] text-ink outline-none resize-y leading-relaxed"
                    />
                    <div className="flex items-center justify-between text-[10.5px] text-muted">
                      <span className="tabular-nums">{formatTimestamp(n.updatedAt)}</span>
                      <button
                        type="button"
                        onClick={() => props.onInsertText(n.body)}
                        className="text-accent hover:underline"
                      >
                        {t("Insert")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ══ COMMENTS ══ */}
        {kind === 'comments' && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!commentText.trim()) return;
                props.onAddComment(commentText.trim());
                setCommentText('');
              }}
              className="space-y-2 pb-3 border-b border-line"
            >
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t("Add comment on current selection…")}
                dir="auto"
                rows={2}
                className="w-full p-2 text-[12px] bg-surface-subtle border border-line rounded text-ink resize-y"
              />
              <button
                type="submit"
                className="w-full h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium"
              >
                {t("Add Comment")}
              </button>
            </form>

            {docComments.length === 0 ? (
              <p className="text-muted text-[12px]">
                {t("Select text in the manuscript and add a comment to review later.")}
              </p>
            ) : (
              <div className="space-y-2.5">
                {docComments.map((c) => (
                  <div
                    key={c.id}
                    className={`p-2.5 rounded border border-line bg-surface-subtle space-y-1.5 ${
                      c.resolved ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>
                        <strong className="text-ink font-medium">{c.author}</strong> ·{' '}
                        <span className="tabular-nums">{formatTimestamp(c.createdAt)}</span>
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => props.onToggleResolveComment(c.id)}
                          className={`p-1 rounded hover:bg-surface ${
                            c.resolved ? 'text-accent' : 'text-muted'
                          }`}
                          title={c.resolved ? 'Reopen' : 'Resolve'}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onDeleteComment(c.id)}
                          className="p-1 rounded text-muted hover:text-danger hover:bg-surface"
                          title={t("Delete comment")}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {c.anchorText && (
                      <div
                        dir="auto"
                        className="text-[11px] text-muted italic border-b border-line pb-1 truncate"
                      >
                        “{c.anchorText}”
                      </div>
                    )}
                    <p dir="auto" className="text-[12px] text-ink leading-relaxed">
                      {c.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ══ MULTI-LANGUAGE SPELL-CHECK ══ */}
        {kind === 'spellcheck' && (
          <>
            <div className="space-y-2.5 pb-3 border-b border-line">
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-muted block">
                  {t("Document Language Mode")}
                </span>
                <select
                  value={docSpellMode}
                  onChange={(e) => props.onSetSpellMode(e.target.value as SpellMode)}
                  className="w-full h-7.5 px-2 text-[12px] bg-surface-subtle border border-line rounded text-ink"
                >
                  {(['auto', 'he', 'arc', 'en', 'off'] as const).map((m) => (
                    <option key={m} value={m}>
                      {SPELL_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </label>

              {(docSpellMode === 'auto' || docSpellMode === 'arc') && (
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-muted">{t("Aramaic matching")}</span>
                  <select
                    aria-label="Aramaic matching strictness"
                    value={props.aramaicStrictness}
                    onChange={(e) =>
                      props.onSetAramaicStrictness(e.target.value as AramaicStrictness)
                    }
                    className="h-6 px-1.5 text-[11px] bg-surface-subtle border border-line rounded text-ink"
                  >
                    <option value="conservative">{t("Conservative")}</option>
                    <option value="balanced">{t("Balanced")}</option>
                  </select>
                </div>
              )}

              <label className="flex items-center justify-between gap-2 text-[11.5px] cursor-pointer">
                <span className="text-muted">{t("Auto-check while typing")}</span>
                <input
                  type="checkbox"
                  checked={props.spellCheckOnType}
                  onChange={props.onToggleAutoSpell}
                />
              </label>

              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={docSpellMode === 'off'}
                  onClick={props.onRunSpellCheck}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{t("Recheck")}</span>
                </button>
                <button
                  type="button"
                  disabled={docSpellMode === 'off'}
                  onClick={props.onToggleSpellMarks}
                  className={`px-2.5 h-7 rounded border text-[11.5px] disabled:opacity-40 ${
                    props.isSpellMarked
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  {props.isSpellMarked ? 'Hide Marks' : 'Show Marks'}
                </button>
              </div>

              <div className="text-[10.5px] text-muted tabular-nums leading-relaxed">
                Offline · Hebrew{' '}
                {dictStatus.hebrewLoaded ? dictStatus.hebrewSize.toLocaleString() : '…'} · Aramaic{' '}
                {dictStatus.aramaicSize.toLocaleString()} · English{' '}
                {dictStatus.englishLoaded ? 'Ready' : '…'}
              </div>
            </div>

            {docSpellMode === 'off' ? (
              <p className="text-muted text-[12px] leading-relaxed">
                {t("Spell-checking is disabled for this document. Select a language mode above to enable it.")}
              </p>
            ) : props.spellIssues.length === 0 ? (
              <p className="text-muted text-[12px] leading-relaxed">
                {t("No unrecognized words found in this document.")}
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11.5px] text-muted tabular-nums">
                  <span>
                    {props.spellIssues.length} unrecognized{' '}
                    {props.spellIssues.length === 1 ? 'word' : 'words'}
                  </span>
                </div>
                {props.spellIssues.map((issue) => (
                  <div
                    key={issue.clean}
                    className="p-2.5 rounded border border-line bg-surface-subtle space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        dir={issue.language === 'en' ? 'ltr' : 'rtl'}
                        onClick={() => props.onJumpToSpellWord(issue.clean)}
                        className="text-[13.5px] font-semibold text-ink hover:text-accent text-start truncate"
                        title={t("Jump to occurrence in document")}
                      >
                        {issue.word}
                      </button>
                      <span className="text-[10.5px] text-muted tabular-nums shrink-0">
                        {SPELL_LANG_SHORT[issue.language]} · ×{issue.count}
                      </span>
                    </div>
                    {issue.suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {issue.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            dir={issue.language === 'en' ? 'ltr' : 'rtl'}
                            onClick={() => props.onReplaceSpellWord(issue.word, sug)}
                            className="px-2 py-0.5 text-[12px] rounded border border-line bg-surface text-ink hover:border-accent hover:text-accent"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-[11px]">
                      <button
                        type="button"
                        onClick={() => props.onAddCustomWord(issue.word)}
                        className="text-accent hover:underline"
                      >
                        {t("Add to Dictionary")}
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onIgnoreSpellWord(issue.clean)}
                        className="text-muted hover:text-ink"
                      >
                        {t("Ignore in Doc")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {ignoredCount > 0 && (
              <div className="pt-2 border-t border-line flex items-center justify-between text-[11px] text-muted tabular-nums">
                <span>{ignoredCount} ignored in this document</span>
                <button
                  type="button"
                  onClick={props.onClearIgnoredWords}
                  className="text-accent hover:underline"
                >
                  {t("Restore")}
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-line space-y-2">
              <div className="text-[11.5px] font-medium text-ink tabular-nums">
                Personal Dictionary ({props.customDictionary.length})
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const w = newDictWord.trim();
                  if (!w) return;
                  props.onAddCustomWord(w);
                  setNewDictWord('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={newDictWord}
                  onChange={(e) => setNewDictWord(e.target.value)}
                  placeholder={t("Add Hebrew, Aramaic, or English…")}
                  dir="auto"
                  className="flex-1 min-w-0 h-7 px-2 text-[12px] bg-surface-subtle border border-line rounded text-ink"
                />
                <button
                  type="submit"
                  className="px-2 h-7 rounded border border-line text-muted hover:text-ink hover:bg-surface-subtle"
                  title={t("Add to personal dictionary")}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
              {props.customDictionary.length > 0 && (
                <div className="max-h-36 overflow-y-auto divide-y divide-line border border-line rounded">
                  {props.customDictionary.map((w) => (
                    <div
                      key={w}
                      className="px-2 py-1 flex items-center justify-between text-[12px]"
                    >
                      <span dir="auto" className="text-ink">
                        {w}
                      </span>
                      <button
                        type="button"
                        onClick={() => props.onRemoveCustomWord(w)}
                        className="text-muted hover:text-danger"
                        title={t("Remove word")}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10.5px] text-muted leading-relaxed pt-1">
                {t("Aramaic mode uses an offline lexical and inflectional recognizer with conservative variant matching; right-click any underlined word for Ignore Once.")}
              </p>
            </div>
          </>
        )}

        {/* ══ ARCHIVE ══ */}
        {kind === 'archive' && (
          <>
            <div className="space-y-2 pb-3 border-b border-line">
              <button
                type="button"
                onClick={props.onSaveToArchive}
                className="w-full h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium"
              >
                {t("Archive Current Document")}
              </button>
              <div className="flex items-center gap-1.5 h-7 px-2 bg-surface-subtle border border-line rounded focus-within:border-accent">
                <Search className="w-3.5 h-3.5 shrink-0 text-muted" aria-hidden="true" />
                <input
                  type="text"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  placeholder={t("Filter archive…")}
                  dir="auto"
                  className="flex-1 min-w-0 h-full text-[12px] text-ink bg-transparent outline-none"
                />
              </div>
            </div>

            {filteredArchive.length === 0 ? (
              <p className="text-muted text-[12px]">
                {props.archive.length === 0
                  ? 'Archive is empty. Save completed drafts here for safekeeping.'
                  : 'No archived documents match your filter.'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredArchive.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded border border-line bg-surface-subtle space-y-1.5"
                  >
                    <div dir="auto" className="font-semibold text-[12.5px] text-ink truncate">
                      {a.title}
                    </div>
                    <div className="text-[11px] text-muted tabular-nums">
                      {formatTimestamp(a.archivedAt)} · {a.wordCount} words
                    </div>
                    <div className="flex items-center gap-3 pt-1 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => props.onRestoreArchive(a)}
                        className="inline-flex items-center gap-1 text-accent hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{t("Open Copy")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDeleteArchive(a.id)}
                        className="text-muted hover:text-danger"
                      >
                        {t("Delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ══ BACKUPS ══ */}
        {kind === 'backups' && (
          <>
            <div className="space-y-2 pb-3 border-b border-line">
              <p className="text-[11.5px] text-muted leading-relaxed">
                {t("Ktav keeps rolling offline backup snapshots automatically alongside manual checkpoints.")}
              </p>
              <button
                type="button"
                onClick={props.onCreateBackup}
                className="w-full h-7 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium"
              >
                {t("Create Snapshot Now")}
              </button>
            </div>

            {props.backups.length === 0 ? (
              <p className="text-muted text-[12px]">{t("No backup snapshots recorded yet.")}</p>
            ) : (
              <div className="space-y-2">
                {props.backups.map((b) => (
                  <div
                    key={b.id}
                    className="p-2.5 rounded border border-line bg-surface-subtle space-y-1"
                  >
                    <div dir="auto" className="font-medium text-[12px] text-ink truncate">
                      {b.title}
                    </div>
                    <div className="text-[11px] text-muted tabular-nums">
                      {formatTimestamp(b.savedAt)} · {b.wordCount} words · {b.reason}
                    </div>
                    <div className="flex items-center gap-3 pt-1 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => props.onRestoreBackup(b)}
                        className="text-accent hover:underline"
                      >
                        {t("Restore as Tab")}
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDeleteBackup(b.id)}
                        className="text-muted hover:text-danger"
                      >
                        {t("Delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* ══ CROSS-DOCUMENT LOCAL SEARCH ══ */}
        {kind === 'search' && (
          <>
            <div className="space-y-1.5 pb-2 border-b border-line">
              <div className="flex items-center gap-1.5 h-8 px-2 bg-surface-subtle border border-line rounded focus-within:border-accent">
                <Search className="w-3.5 h-3.5 shrink-0 text-muted" aria-hidden="true" />
                <input
                  type="text"
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                  placeholder={t("Search tabs, archive, notes…")}
                  dir="auto"
                  autoFocus
                  className="flex-1 min-w-0 h-full text-[12px] text-ink bg-transparent outline-none"
                />
              </div>
              <p className="text-[11px] text-muted">
                {t("Offline local search across all open manuscripts, archive items, sticky notes, and clips.")}
              </p>
            </div>

            {libQuery.trim().length < 2 ? (
              <p className="text-muted text-[12px]">{t("Type at least 2 characters to search.")}</p>
            ) : libraryMatches.length === 0 ? (
              <p className="text-muted text-[12px]">{t("No matches found in local storage.")}</p>
            ) : (
              <div className="space-y-2">
                {libraryMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={m.onOpen}
                    className="w-full text-start p-2.5 rounded border border-line bg-surface-subtle hover:border-accent transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span dir="auto" className="font-semibold text-[12px] text-ink truncate">
                        {m.title}
                      </span>
                      <span className="text-[10.5px] text-muted shrink-0">{m.source}</span>
                    </div>
                    <p dir="auto" className="text-[11.5px] text-muted line-clamp-2 leading-relaxed">
                      {m.snippet}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
