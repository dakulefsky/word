import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2, Minus, Plus, RotateCcw, Upload, X } from 'lucide-react';
import type {
  ActiveFormatState,
  AramaicStrictness,
  ArchiveEntry,
  BackupSnapshot,
  DocComment,
  DocDirection,
  DrawerKind,
  HeadingOutlineItem,
  KtavDocument,
  KtavMacro,
  MacroAction,
  OpenFileResult,
  PersistedWorkspace,
  QuickClip,
  RecoveryJournal,
  SpellIssue,
  SpellLanguage,
  SpellMode,
  StickyNote,
  WorkspaceSettings,
} from './types/ktav';
import { KtavHost } from './services/hostAdapter';
import {
  exportToDocxBytes,
  exportToPlainText,
  exportToStandaloneHtml,
  importDocxBytes,
} from './services/docxService';
import {
  clearSpellMarks,
  getSuggestions,
  initEnglishDictionary,
  markSpellErrorsInDom,
  normalizePersonalWord,
  scanHtmlForSpellIssues,
  SPELL_LANG_SHORT,
  SPELL_MODE_LABELS,
} from './services/spellService';
import { DEFAULT_FONT_STACK, findFontByCss } from './services/fonts';
import {
  countDocumentStats,
  createNewDocument,
  createStarterDocument,
  DEFAULT_CLIPS,
  DEFAULT_MACROS,
  DEFAULT_SETTINGS,
  formatGregorianDate,
  formatHebrewDate,
  sanitizeImportedHtml,
} from './services/defaults';
import { TopBar } from './components/TopBar';
import { SideDrawer } from './components/SideDrawer';
import {
  AboutDialog,
  BookCompilerDialog,
  ClipsDialog,
  ConfirmCloseDialog,
  FindReplaceBar,
  LinkDialog,
  MacrosDialog,
  PageSetupDialog,
  TableDialog,
  TemplatesDialog,
} from './components/Dialogs';

type ActiveDialog =
  | null
  | 'templates'
  | 'table'
  | 'link'
  | 'paragraph'
  | 'macros'
  | 'clips'
  | 'book'
  | 'about';

interface ContextMenuState {
  x: number;
  y: number;
  spellWord: string | null;
  spellClean: string | null;
  spellLang: SpellLanguage | null;
  spellOccKey: string | null;
  spellSuggestions: string[];
  inTable: boolean;
}

const DEFAULT_FORMAT: ActiveFormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  superscript: false,
  subscript: false,
  align: 'right',
  direction: 'rtl',
  blockTag: 'p',
  fontName: DEFAULT_FONT_STACK,
  fontSizePt: '13',
  foreColor: '#181a1f',
  backColor: 'transparent',
  orderedList: false,
  unorderedList: false,
  inTable: false,
};

function clearFindHighlights(container: HTMLElement): void {
  container.querySelectorAll('mark.ktav-find-hl').forEach((m) => {
    const p = m.parentNode;
    if (!p) return;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    p.removeChild(m);
  });
  container.normalize();
}

function getCleanEditorHtml(container: HTMLElement): string {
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

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default function App() {
  const initialDoc = useMemo(() => createStarterDocument(), []);
  const [ready, setReady] = useState(false);
  const [documents, setDocuments] = useState<KtavDocument[]>([initialDoc]);
  const [activeDocId, setActiveDocId] = useState<string>(initialDoc.id);
  const [archive, setArchive] = useState<ArchiveEntry[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [stickyNotes, setStickyNotes] = useState<StickyNote[]>([
    {
      id: 'note_starter',
      title: 'מקורות להמשך עיון',
      body: 'רמב״ם הלכות קריאת שמע פרק א׳ הלכה ט׳; שו״ע או״ח סימן רל״ה.',
      color: 'amber',
      pinned: true,
      updatedAt: Date.now(),
    },
  ]);
  const [comments, setComments] = useState<DocComment[]>([]);
  const [macros, setMacros] = useState<KtavMacro[]>(DEFAULT_MACROS);
  const [clips, setClips] = useState<QuickClip[]>(DEFAULT_CLIPS);
  const [customDictionary, setCustomDictionary] = useState<string[]>([]);
  const [ignoredOnceKeys, setIgnoredOnceKeys] = useState<Set<string>>(() => new Set());
  const [englishDictReady, setEnglishDictReady] = useState(false);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
      : false
  );

  // UI state
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind>(null);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog>(null);
  const [closingDocId, setClosingDocId] = useState<string | null>(null);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [isReadMode, setIsReadMode] = useState(false);
  const [isTrackChanges, setIsTrackChanges] = useState(false);
  const [isSpellMarked, setIsSpellMarked] = useState(false);
  const [spellIssues, setSpellIssues] = useState<SpellIssue[]>([]);
  const [isFormatPainter, setIsFormatPainter] = useState(false);
  const paintedStyleRef = useRef<{
    bold: boolean;
    italic: boolean;
    underline: boolean;
    color: string;
    font: string;
    size: string;
  } | null>(null);

  // Macro recording
  const [isRecordingMacro, setIsRecordingMacro] = useState(false);
  const recordedActionsRef = useRef<MacroAction[]>([]);

  // Save & recovery status
  const [saveStatus, setSaveStatus] = useState<'Saved' | 'Saving…' | 'Unsaved'>('Saved');
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryJournal | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Find & Replace
  const [findOpen, setFindOpen] = useState(false);
  const [findShowReplace, setFindShowReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findReplace, setFindReplace] = useState('');
  const [findCase, setFindCase] = useState(false);
  const [findMatches, setFindMatches] = useState<number>(0);
  const [findActiveIdx, setFindActiveIdx] = useState<number>(0);

  // Selected image for resizing
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);
  const [selectedImgWidthPct, setSelectedImgWidthPct] = useState<number>(100);

  // Custom context menu
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  // Format bar state
  const [format, setFormat] = useState<ActiveFormatState>(DEFAULT_FORMAT);

  // Refs
  const editorRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadedDocIdRef = useRef<string | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const spellTimerRef = useRef<number | null>(null);
  const lastBackupTimeRef = useRef<number>(0);
  const undoStacksRef = useRef<Map<string, { stack: string[]; idx: number }>>(new Map());
  const [undoVersion, setUndoVersion] = useState(0);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) || documents[0],
    [documents, activeDocId]
  );

  const activeSpellMode: SpellMode = activeDoc?.spellMode || 'auto';

  const customDictSet = useMemo(
    () => new Set(customDictionary.map((w) => normalizePersonalWord(w)).filter(Boolean)),
    [customDictionary]
  );

  const ignoredDocWordsSet = useMemo(
    () =>
      new Set(
        (activeDoc?.ignoredWords || []).map((w) => normalizePersonalWord(w)).filter(Boolean)
      ),
    [activeDoc?.ignoredWords]
  );

  const resolvedDark = useMemo(() => {
    if (settings.theme === 'dark') return true;
    if (settings.theme === 'light') return false;
    return systemDark;
  }, [settings.theme, systemDark]);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedDark);
  }, [resolvedDark]);

  // System theme listeners (browser + Electron nativeTheme)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMq = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq?.addEventListener('change', onMq);

    let unsubElectron: (() => void) | undefined;
    if (window.ktavElectron) {
      window.ktavElectron.getSystemTheme().then((t) => setSystemDark(t === 'dark')).catch(() => {});
      unsubElectron = window.ktavElectron.onSystemThemeChange((t) => setSystemDark(t === 'dark'));
    }

    return () => {
      mq?.removeEventListener('change', onMq);
      unsubElectron?.();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Live workspace snapshot ref for shutdown / IPC handlers
  const workspaceRef = useRef<PersistedWorkspace | null>(null);
  useEffect(() => {
    workspaceRef.current = {
      version: 2,
      documents,
      activeDocId: activeDoc.id,
      archive,
      stickyNotes,
      comments,
      macros,
      clips,
      customDictionary,
      settings,
    };
  }, [documents, activeDoc.id, archive, stickyNotes, comments, macros, clips, customDictionary, settings]);

  // Initial load from KtavHost (Electron disk or browser IndexedDB)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [saved, savedBackups, recovery] = await Promise.all([
          KtavHost.loadWorkspace(),
          KtavHost.loadBackups(),
          KtavHost.readRecovery(),
        ]);
        if (cancelled) return;

        if (saved && Array.isArray(saved.documents) && saved.documents.length > 0) {
          setDocuments(saved.documents);
          const hasActive = saved.documents.some((d) => d.id === saved.activeDocId);
          setActiveDocId(hasActive ? saved.activeDocId : saved.documents[0].id);
          if (Array.isArray(saved.archive)) setArchive(saved.archive);
          if (Array.isArray(saved.stickyNotes)) setStickyNotes(saved.stickyNotes);
          if (Array.isArray(saved.comments)) setComments(saved.comments);
          if (Array.isArray(saved.macros)) setMacros(saved.macros);
          if (Array.isArray(saved.clips)) setClips(saved.clips);
          if (Array.isArray(saved.customDictionary)) setCustomDictionary(saved.customDictionary);
          if (saved.settings) {
            setSettings({ ...DEFAULT_SETTINGS, ...saved.settings });
          }
        }
        if (Array.isArray(savedBackups)) setBackups(savedBackups);
        if (recovery && !recovery.cleanShutdown && recovery.documents?.length > 0) {
          setRecoveryBanner(recovery);
        }
      } catch {
        // Fresh start if storage is unavailable
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    void initEnglishDictionary().then((ok) => {
      if (!cancelled && ok) setEnglishDictReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Push HTML snapshot into custom per-document undo stack
  const pushUndoSnapshot = useCallback((docId: string, html: string) => {
    const entry = undoStacksRef.current.get(docId) || { stack: [], idx: -1 };
    if (entry.stack[entry.idx] === html) return;
    entry.stack = entry.stack.slice(0, entry.idx + 1);
    entry.stack.push(html);
    if (entry.stack.length > 80) entry.stack.shift();
    entry.idx = entry.stack.length - 1;
    undoStacksRef.current.set(docId, entry);
    setUndoVersion((v) => v + 1);
  }, []);

  // Load active document HTML into contentEditable when switching tabs or finishing boot
  useEffect(() => {
    if (!ready || !editorRef.current || !activeDoc) return;
    if (loadedDocIdRef.current === activeDoc.id) return;

    editorRef.current.innerHTML = activeDoc.contentHtml || '<p dir="rtl"><br></p>';
    loadedDocIdRef.current = activeDoc.id;
    setSelectedImg(null);
    setIsSpellMarked(false);
    setIgnoredOnceKeys(new Set());

    if (!undoStacksRef.current.has(activeDoc.id)) {
      pushUndoSnapshot(activeDoc.id, activeDoc.contentHtml);
    }
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = activeDoc.scrollTop || 0;
      }
    });
  }, [ready, activeDoc, pushUndoSnapshot]);

  // Persist workspace reliably + crash recovery journal
  const persistNow = useCallback(async () => {
    if (!workspaceRef.current) return;
    setSaveStatus('Saving…');
    try {
      await KtavHost.saveWorkspace(workspaceRef.current);
      await KtavHost.writeRecovery({
        cleanShutdown: false,
        timestamp: Date.now(),
        activeDocId: workspaceRef.current.activeDocId,
        documents: workspaceRef.current.documents,
      });
      setSaveStatus('Saved');

      // Rolling automatic backup every 3 minutes while editing
      const now = Date.now();
      const curDoc = workspaceRef.current.documents.find(
        (d) => d.id === workspaceRef.current!.activeDocId
      );
      if (curDoc && now - lastBackupTimeRef.current > 180_000) {
        lastBackupTimeRef.current = now;
        const snap: BackupSnapshot = {
          id: `bak_${now}`,
          docId: curDoc.id,
          title: curDoc.title,
          contentHtml: curDoc.contentHtml,
          savedAt: now,
          reason: 'autosave',
          wordCount: countDocumentStats(curDoc.contentHtml).words,
        };
        await KtavHost.saveBackup(snap);
        setBackups(await KtavHost.loadBackups());
      }
    } catch {
      setSaveStatus('Unsaved');
    }
  }, []);

  const scheduleAutosave = useCallback(() => {
    setSaveStatus('Unsaved');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistNow();
    }, settings.autosaveIntervalMs);
  }, [persistNow, settings.autosaveIntervalMs]);

  // Mark clean shutdown on graceful close (Electron IPC + beforeunload)
  useEffect(() => {
    const onUnload = () => {
      if (workspaceRef.current) {
        void KtavHost.saveWorkspace(workspaceRef.current);
        void KtavHost.writeRecovery({
          cleanShutdown: true,
          timestamp: Date.now(),
          activeDocId: workspaceRef.current.activeDocId,
          documents: workspaceRef.current.documents,
        });
      }
    };
    window.addEventListener('beforeunload', onUnload);

    let unsubClose: (() => void) | undefined;
    if (window.ktavElectron) {
      unsubClose = window.ktavElectron.onAppBeforeClose(async () => {
        if (workspaceRef.current) {
          await KtavHost.saveWorkspace(workspaceRef.current);
          await KtavHost.writeRecovery({
            cleanShutdown: true,
            timestamp: Date.now(),
            activeDocId: workspaceRef.current.activeDocId,
            documents: workspaceRef.current.documents,
          });
        }
        window.ktavElectron?.confirmCloseReady();
      });
    }

    return () => {
      window.removeEventListener('beforeunload', onUnload);
      unsubClose?.();
    };
  }, []);

  // Auto-save whenever non-editor metadata changes after boot
  useEffect(() => {
    if (!ready) return;
    scheduleAutosave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archive, stickyNotes, comments, macros, clips, customDictionary, settings]);

  // Sync editor DOM -> React document state
  const commitEditorChange = useCallback(
    (recordUndo = true) => {
      const el = editorRef.current;
      if (!el || !activeDoc) return;
      const cleanHtml = getCleanEditorHtml(el);
      if (recordUndo) {
        pushUndoSnapshot(activeDoc.id, cleanHtml);
      }
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id
            ? { ...d, contentHtml: cleanHtml, dirty: true, updatedAt: Date.now() }
            : d
        )
      );
      scheduleAutosave();
    },
    [activeDoc, pushUndoSnapshot, scheduleAutosave]
  );

  // Sync toolbar state with live selection
  const refreshFormatState = useCallback(() => {
    const sel = window.getSelection();
    const editor = editorRef.current;
    if (!sel || !sel.rangeCount || !editor || !editor.contains(sel.anchorNode)) return;

    let node: Node | null = sel.anchorNode;
    let blockEl: HTMLElement | null = null;
    let inTable = false;
    while (node && node !== editor) {
      if (node.nodeType === 1) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'td' || tag === 'th' || tag === 'table') inTable = true;
        if (!blockEl && ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li', 'div'].includes(tag)) {
          blockEl = el;
        }
      }
      node = node.parentNode;
    }

    const blockTag = blockEl ? blockEl.tagName.toLowerCase() : 'p';
    const normalizedBlock = ['h1', 'h2', 'h3', 'blockquote'].includes(blockTag) ? blockTag : 'p';
    const computedDir = blockEl
      ? ((blockEl.getAttribute('dir') || window.getComputedStyle(blockEl).direction) as DocDirection)
      : activeDoc.direction;

    let align: ActiveFormatState['align'] = computedDir === 'rtl' ? 'right' : 'left';
    if (document.queryCommandState('justifyCenter')) align = 'center';
    else if (document.queryCommandState('justifyFull')) align = 'justify';
    else if (document.queryCommandState('justifyLeft')) align = 'left';
    else if (document.queryCommandState('justifyRight')) align = 'right';

    const anchorEl =
      sel.anchorNode?.nodeType === 1
        ? (sel.anchorNode as HTMLElement)
        : sel.anchorNode?.parentElement;
    const cs = anchorEl ? window.getComputedStyle(anchorEl) : null;
    const ptSize = cs ? String(Math.round(parseFloat(cs.fontSize) * 0.75)) : '13';
    const detectedFont = findFontByCss(cs?.fontFamily)?.cssStack || settings.defaultFont;

    setFormat({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strike: document.queryCommandState('strikeThrough'),
      superscript: document.queryCommandState('superscript'),
      subscript: document.queryCommandState('subscript'),
      align,
      direction: computedDir === 'ltr' ? 'ltr' : 'rtl',
      blockTag: normalizedBlock,
      fontName: detectedFont,
      fontSizePt: ptSize,
      foreColor: cs?.color || '#181a1f',
      backColor: cs?.backgroundColor || 'transparent',
      orderedList: document.queryCommandState('insertOrderedList'),
      unorderedList: document.queryCommandState('insertUnorderedList'),
      inTable,
    });
  }, [activeDoc.direction, settings.defaultFont]);

  useEffect(() => {
    const onSel = () => refreshFormatState();
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [refreshFormatState]);

  // Derived outline & document stats
  const stats = useMemo(
    () => countDocumentStats(activeDoc?.contentHtml || ''),
    [activeDoc?.contentHtml]
  );

  const outline = useMemo<HeadingOutlineItem[]>(() => {
    if (typeof DOMParser === 'undefined' || !activeDoc) return [];
    const doc = new DOMParser().parseFromString(`<div>${activeDoc.contentHtml}</div>`, 'text/html');
    const headings = Array.from(doc.querySelectorAll('h1, h2, h3'));
    return headings
      .map((h, index) => ({
        id: `h_${index}`,
        level: Number(h.tagName.slice(1)),
        text: (h.textContent || '').trim() || '(Empty heading)',
        index,
      }))
      .filter((h) => h.text.length > 0);
  }, [activeDoc]);

  // Undo / Redo availability
  const { canUndo, canRedo } = useMemo(() => {
    void undoVersion;
    const entry = undoStacksRef.current.get(activeDoc.id);
    if (!entry) return { canUndo: false, canRedo: false };
    return {
      canUndo: entry.idx > 0,
      canRedo: entry.idx < entry.stack.length - 1,
    };
  }, [activeDoc.id, undoVersion]);

  const handleUndo = useCallback(() => {
    if (activeDoc.protected || !editorRef.current) return;
    const entry = undoStacksRef.current.get(activeDoc.id);
    if (!entry || entry.idx <= 0) return;
    entry.idx--;
    const html = entry.stack[entry.idx];
    editorRef.current.innerHTML = html;
    setDocuments((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, contentHtml: html, dirty: true } : d))
    );
    setUndoVersion((v) => v + 1);
    scheduleAutosave();
  }, [activeDoc.id, activeDoc.protected, scheduleAutosave]);

  const handleRedo = useCallback(() => {
    if (activeDoc.protected || !editorRef.current) return;
    const entry = undoStacksRef.current.get(activeDoc.id);
    if (!entry || entry.idx >= entry.stack.length - 1) return;
    entry.idx++;
    const html = entry.stack[entry.idx];
    editorRef.current.innerHTML = html;
    setDocuments((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, contentHtml: html, dirty: true } : d))
    );
    setUndoVersion((v) => v + 1);
    scheduleAutosave();
  }, [activeDoc.id, activeDoc.protected, scheduleAutosave]);

  // Core execCommand helper with macro recording
  const handleExec = useCallback(
    (cmd: string, value?: string) => {
      if (activeDoc.protected && !['copy', 'selectAll'].includes(cmd)) {
        showToast('Document is locked (Read-Only).');
        return;
      }
      editorRef.current?.focus();
      document.execCommand(cmd, false, value);
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'exec', command: cmd, value });
      }
      commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, commitEditorChange, isRecordingMacro, refreshFormatState, showToast]
  );

  const handleSetFont = useCallback(
    (font: string) => {
      if (activeDoc.protected || !editorRef.current) return;
      editorRef.current.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed && editorRef.current.contains(sel.anchorNode)) {
        document.execCommand('fontName', false, 'KTAV_FONT_SENTINEL');
        editorRef.current.querySelectorAll('font[face="KTAV_FONT_SENTINEL"]').forEach((f) => {
          const span = document.createElement('span');
          span.style.fontFamily = font;
          span.innerHTML = f.innerHTML;
          f.replaceWith(span);
        });
        commitEditorChange(true);
      } else {
        setSettings((s) => ({ ...s, defaultFont: font }));
      }
      setFormat((prev) => ({ ...prev, fontName: font }));
      refreshFormatState();
    },
    [activeDoc.protected, commitEditorChange, refreshFormatState]
  );

  const handleSetFontSizePt = useCallback(
    (pt: number) => {
      if (activeDoc.protected || !editorRef.current) return;
      editorRef.current.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed) {
        document.execCommand('fontSize', false, '7');
        editorRef.current.querySelectorAll('font[size="7"]').forEach((f) => {
          const span = document.createElement('span');
          span.style.fontSize = `${pt}pt`;
          span.innerHTML = f.innerHTML;
          f.replaceWith(span);
        });
      } else {
        setSettings((s) => ({ ...s, defaultFontSizePt: pt }));
      }
      commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, commitEditorChange, refreshFormatState]
  );

  const handleSetBlock = useCallback(
    (tag: string) => {
      if (activeDoc.protected) return;
      editorRef.current?.focus();
      document.execCommand('formatBlock', false, `<${tag}>`);
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'heading', value: tag });
      }
      commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, commitEditorChange, isRecordingMacro, refreshFormatState]
  );

  const getSelectedBlocks = (): HTMLElement[] => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel || !sel.rangeCount) return [];
    const range = sel.getRangeAt(0);
    const candidates = Array.from(
      editor.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, div')
    ) as HTMLElement[];
    const matched = candidates.filter((el) => {
      if (el.classList.contains('ktav-fn-section') || el.classList.contains('ktav-toc')) return false;
      try {
        return range.intersectsNode(el);
      } catch {
        return false;
      }
    });
    if (matched.length > 0) return matched;

    let n: Node | null = sel.anchorNode;
    while (n && n !== editor) {
      if (n.nodeType === 1) return [n as HTMLElement];
      n = n.parentNode;
    }
    return [];
  };

  const handleSetParagraphDir = useCallback(
    (dir: DocDirection) => {
      if (activeDoc.protected) return;
      const blocks = getSelectedBlocks();
      if (blocks.length === 0 && editorRef.current) {
        editorRef.current.setAttribute('dir', dir);
      } else {
        blocks.forEach((b) => {
          b.setAttribute('dir', dir);
          b.style.direction = dir;
          if (!b.style.textAlign || b.style.textAlign === 'left' || b.style.textAlign === 'right') {
            b.style.textAlign = dir === 'rtl' ? 'right' : 'left';
          }
        });
      }
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'direction', value: dir });
      }
      commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, commitEditorChange, isRecordingMacro, refreshFormatState]
  );

  const handleSetLineHeight = useCallback(
    (lh: number) => {
      if (activeDoc.protected) return;
      const blocks = getSelectedBlocks();
      if (blocks.length > 0) {
        blocks.forEach((b) => {
          b.style.lineHeight = String(lh);
        });
        commitEditorChange(true);
      } else {
        setSettings((s) => ({ ...s, defaultLineHeight: lh }));
      }
    },
    [activeDoc.protected, commitEditorChange]
  );

  const handleIndent = useCallback(
    (delta: 'in' | 'out') => {
      if (activeDoc.protected) return;
      const blocks = getSelectedBlocks();
      blocks.forEach((b) => {
        const cur = parseInt(b.style.marginInlineStart || '0', 10) || 0;
        const next = Math.max(0, Math.min(240, cur + (delta === 'in' ? 28 : -28)));
        b.style.marginInlineStart = next ? `${next}px` : '';
      });
      commitEditorChange(true);
    },
    [activeDoc.protected, commitEditorChange]
  );

  const handleInsertText = useCallback(
    (text: string) => {
      if (activeDoc.protected) return;
      editorRef.current?.focus();
      if (isTrackChanges) {
        const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        document.execCommand('insertHTML', false, `<ins class="ktav-ins">${safe}</ins>`);
      } else {
        document.execCommand('insertText', false, text);
      }
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'text', value: text });
      }
      commitEditorChange(true);
    },
    [activeDoc.protected, commitEditorChange, isRecordingMacro, isTrackChanges]
  );

  const handleInsertHtml = useCallback(
    (html: string) => {
      if (activeDoc.protected) return;
      editorRef.current?.focus();
      document.execCommand('insertHTML', false, html);
      commitEditorChange(true);
    },
    [activeDoc.protected, commitEditorChange]
  );

  const handleInsertImage = useCallback(() => {
    if (activeDoc.protected) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/gif,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          handleInsertHtml(
            `<img src="${reader.result}" alt="${file.name.replace(/"/g, '&quot;')}" style="width:65%;" />`
          );
          showToast(`Inserted image: ${file.name}`);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }, [activeDoc.protected, handleInsertHtml, showToast]);

  const handleInsertFootnote = useCallback(() => {
    if (activeDoc.protected || !editorRef.current) return;
    const nextNum = (activeDoc.footnotesCount || 0) + 1;
    handleInsertHtml(`<sup class="ktav-fn-ref" data-fn="${nextNum}">[${nextNum}]</sup>`);

    let section = editorRef.current.querySelector('.ktav-fn-section') as HTMLElement | null;
    if (!section) {
      section = document.createElement('div');
      section.className = 'ktav-fn-section';
      section.setAttribute('dir', activeDoc.direction);
      editorRef.current.appendChild(section);
    }
    const p = document.createElement('p');
    p.setAttribute('dir', activeDoc.direction);
    p.innerHTML = `<strong>[${nextNum}]</strong> `;
    section.appendChild(p);

    setDocuments((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, footnotesCount: nextNum } : d))
    );
    commitEditorChange(true);
    p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeDoc, commitEditorChange, handleInsertHtml]);

  const handleInsertEndnote = useCallback(() => {
    if (activeDoc.protected || !editorRef.current) return;
    const nextNum = (activeDoc.endnotesCount || 0) + 1;
    const hebrewLetters = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב'];
    const marker = hebrewLetters[nextNum - 1] || String(nextNum);
    handleInsertHtml(`<sup class="ktav-fn-ref" data-en="${nextNum}">(${marker})</sup>`);
    const p = document.createElement('p');
    p.setAttribute('dir', activeDoc.direction);
    p.style.fontSize = '0.88em';
    p.innerHTML = `<strong>(${marker})</strong> `;
    editorRef.current.appendChild(p);
    setDocuments((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, endnotesCount: nextNum } : d))
    );
    commitEditorChange(true);
  }, [activeDoc, commitEditorChange, handleInsertHtml]);

  const handleInsertToc = useCallback(() => {
    if (activeDoc.protected) return;
    if (outline.length === 0) {
      showToast('Add Heading 1–3 styles before inserting a Table of Contents.');
      return;
    }
    const items = outline
      .map(
        (h) =>
          `<div style="padding-inline-start:${(h.level - 1) * 16}px;margin:2px 0;">${h.text.replace(/</g, '&lt;')}</div>`
      )
      .join('');
    const title = activeDoc.direction === 'rtl' ? 'תוכן עניינים' : 'Table of Contents';
    handleInsertHtml(
      `<div class="ktav-toc" dir="${activeDoc.direction}"><strong>${title}</strong>${items}</div><p dir="${activeDoc.direction}"><br></p>`
    );
    showToast('Table of Contents inserted.');
  }, [activeDoc.direction, activeDoc.protected, handleInsertHtml, outline, showToast]);

  const handleTableAction = useCallback(
    (action: 'addRow' | 'delRow' | 'addCol' | 'delCol' | 'delTable') => {
      if (activeDoc.protected) return;
      const sel = window.getSelection();
      let node: Node | null = sel?.anchorNode || null;
      let cell: HTMLTableCellElement | null = null;
      let row: HTMLTableRowElement | null = null;
      let table: HTMLTableElement | null = null;

      while (node && node !== editorRef.current) {
        if (node.nodeType === 1) {
          const t = (node as HTMLElement).tagName.toLowerCase();
          if (!cell && (t === 'td' || t === 'th')) cell = node as HTMLTableCellElement;
          if (!row && t === 'tr') row = node as HTMLTableRowElement;
          if (!table && t === 'table') table = node as HTMLTableElement;
        }
        node = node.parentNode;
      }
      if (!table) return;

      if (action === 'delTable') {
        table.remove();
      } else if (action === 'addRow' && row) {
        const newRow = table.insertRow(row.rowIndex + 1);
        const colCount = row.cells.length || 2;
        for (let i = 0; i < colCount; i++) {
          const td = newRow.insertCell();
          td.innerHTML = '<br>';
        }
      } else if (action === 'delRow' && row) {
        if (table.rows.length <= 1) table.remove();
        else row.remove();
      } else if (action === 'addCol' && cell) {
        const idx = cell.cellIndex + 1;
        Array.from(table.rows).forEach((r) => {
          const isHead = r.cells[0]?.tagName.toLowerCase() === 'th';
          const c = document.createElement(isHead ? 'th' : 'td');
          c.innerHTML = '<br>';
          if (idx < r.cells.length) r.insertBefore(c, r.cells[idx]);
          else r.appendChild(c);
        });
      } else if (action === 'delCol' && cell) {
        const idx = cell.cellIndex;
        Array.from(table.rows).forEach((r) => {
          if (r.cells.length <= 1) return;
          r.cells[idx]?.remove();
        });
      }
      commitEditorChange(true);
    },
    [activeDoc.protected, commitEditorChange]
  );

  // Import opened or dropped file
  const handleLoadedFile = useCallback(
    async (res: OpenFileResult) => {
      if (res.canceled || !res.fileName) return;
      const ext = (res.extension || '').toLowerCase();
      const baseTitle = res.fileName.replace(/\.[^.]+$/, '');

      try {
        if (ext === 'docx' && res.data) {
          const imported = await importDocxBytes(res.data);
          const safeHtml = sanitizeImportedHtml(imported.html);
          const doc = createNewDocument({
            title: baseTitle,
            filePath: res.filePath || null,
            contentHtml: safeHtml,
            direction: imported.direction,
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast(`Opened ${res.fileName}`);
        } else if (ext === 'ktav' && res.text) {
          const parsed = JSON.parse(res.text) as Partial<KtavDocument>;
          const doc = createNewDocument({
            title: parsed.title || baseTitle,
            filePath: res.filePath || null,
            contentHtml: sanitizeImportedHtml(parsed.contentHtml || '<p dir="rtl"><br></p>'),
            direction: parsed.direction === 'ltr' ? 'ltr' : 'rtl',
            pageSize: parsed.pageSize === 'Letter' ? 'Letter' : 'A4',
            margins: parsed.margins || 'normal',
            pageBorder: Boolean(parsed.pageBorder),
            tags: Array.isArray(parsed.tags) ? parsed.tags : [],
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast(`Opened ${res.fileName}`);
        } else if ((ext === 'html' || ext === 'htm') && res.text) {
          const parsed = new DOMParser().parseFromString(res.text, 'text/html');
          const safeHtml = sanitizeImportedHtml(parsed.body.innerHTML || res.text);
          const doc = createNewDocument({
            title: baseTitle,
            filePath: res.filePath || null,
            contentHtml: safeHtml,
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast(`Opened ${res.fileName}`);
        } else if (res.text !== undefined) {
          const paras = res.text
            .split(/\r?\n\r?\n+/)
            .map((p) => {
              const safe = p
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\r?\n/g, '<br>');
              return `<p dir="auto">${safe || '<br>'}</p>`;
            })
            .join('');
          const doc = createNewDocument({
            title: baseTitle,
            filePath: res.filePath || null,
            contentHtml: paras || '<p dir="rtl"><br></p>',
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast(`Opened ${res.fileName}`);
        }
      } catch (err) {
        showToast(`Could not open file: ${(err as Error).message}`);
      }
    },
    [showToast]
  );

  // Listen for Windows file association open events in Electron
  useEffect(() => {
    if (!window.ktavElectron) return;
    return window.ktavElectron.onOpenExternalFile(async (filePath) => {
      const res = await window.ktavElectron!.readFileByPath(filePath);
      await handleLoadedFile(res);
    });
  }, [handleLoadedFile]);

  const handleOpenFile = useCallback(async () => {
    const res = await KtavHost.openFile();
    await handleLoadedFile(res);
  }, [handleLoadedFile]);

  const handleExport = useCallback(
    async (formatKind: 'docx' | 'ktav' | 'html' | 'txt', forceDialog = false) => {
      if (!activeDoc) return;
      const html = editorRef.current ? getCleanEditorHtml(editorRef.current) : activeDoc.contentHtml;
      try {
        let bytes: Uint8Array;
        if (formatKind === 'docx') {
          bytes = await exportToDocxBytes({
            title: activeDoc.title,
            html,
            direction: activeDoc.direction,
            pageSize: activeDoc.pageSize,
            margins: activeDoc.margins,
            pageBorder: activeDoc.pageBorder,
            defaultFont: settings.defaultFont,
          });
        } else if (formatKind === 'ktav') {
          bytes = new TextEncoder().encode(
            JSON.stringify({ ...activeDoc, contentHtml: html, ktavFormatVersion: 2 }, null, 2)
          );
        } else if (formatKind === 'html') {
          bytes = exportToStandaloneHtml(activeDoc.title, html, activeDoc.direction);
        } else {
          bytes = exportToPlainText(html);
        }

        const result = await KtavHost.saveFile({
          defaultName: activeDoc.title,
          format: formatKind,
          data: bytes,
          existingPath: activeDoc.filePath,
          forceDialog,
        });

        if (!result.canceled) {
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === activeDoc.id
                ? {
                    ...d,
                    contentHtml: html,
                    dirty: false,
                    filePath: result.filePath ?? d.filePath,
                    updatedAt: Date.now(),
                  }
                : d
            )
          );
          showToast(`Saved ${result.fileName || `${activeDoc.title}.${formatKind}`}`);
        }
      } catch (err) {
        showToast(`Export failed: ${(err as Error).message}`);
      }
    },
    [activeDoc, settings.defaultFont, showToast]
  );

  // Switch active document tab safely
  const switchTab = useCallback(
    (targetId: string) => {
      if (targetId === activeDoc.id) return;
      if (editorRef.current) {
        const cleanHtml = getCleanEditorHtml(editorRef.current);
        const scrollTop = scrollRef.current?.scrollTop || 0;
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === activeDoc.id ? { ...d, contentHtml: cleanHtml, scrollTop } : d
          )
        );
      }
      setActiveDocId(targetId);
    },
    [activeDoc.id]
  );

  const finalizeCloseTab = useCallback(
    (id: string) => {
      setDocuments((prev) => {
        if (prev.length <= 1) {
          const fresh = createNewDocument();
          loadedDocIdRef.current = null;
          setActiveDocId(fresh.id);
          return [fresh];
        }
        const idx = prev.findIndex((d) => d.id === id);
        const next = prev.filter((d) => d.id !== id);
        if (id === activeDocId) {
          const nextIdx = Math.min(idx, next.length - 1);
          loadedDocIdRef.current = null;
          setActiveDocId(next[nextIdx].id);
        }
        return next;
      });
      undoStacksRef.current.delete(id);
      setClosingDocId(null);
    },
    [activeDocId]
  );

  const requestCloseTab = useCallback(
    (id: string) => {
      const target = documents.find((d) => d.id === id);
      if (target?.dirty) {
        setClosingDocId(id);
      } else {
        finalizeCloseTab(id);
      }
    },
    [documents, finalizeCloseTab]
  );

  // Spell-check options helper
  const buildSpellOpts = useCallback(
    (skipActiveWord = false) => ({
      mode: activeSpellMode,
      customDict: customDictSet,
      ignoredDocWords: ignoredDocWordsSet,
      ignoredOnceKeys,
      aramaicStrictness: settings.aramaicStrictness,
      skipActiveWord,
    }),
    [
      activeSpellMode,
      customDictSet,
      ignoredDocWordsSet,
      ignoredOnceKeys,
      settings.aramaicStrictness,
    ]
  );

  // Spell-check actions
  const runSpellCheck = useCallback(
    (applyMarks = true, silent = false) => {
      const el = editorRef.current;
      if (!el) return;
      if (activeSpellMode === 'off') {
        clearSpellMarks(el);
        setSpellIssues([]);
        setIsSpellMarked(false);
        if (!silent) showToast('Spell-check is turned off for this document.');
        return;
      }
      if (applyMarks) {
        const issues = markSpellErrorsInDom(el, buildSpellOpts(silent));
        setSpellIssues(issues);
        setIsSpellMarked(true);
        if (!silent) {
          showToast(
            issues.length === 0
              ? 'Spell-check complete: no unrecognized terms.'
              : `Found ${issues.length} unrecognized ${issues.length === 1 ? 'term' : 'terms'}.`
          );
        }
      } else {
        setSpellIssues(scanHtmlForSpellIssues(activeDoc.contentHtml, buildSpellOpts(false)));
      }
    },
    [activeDoc.contentHtml, activeSpellMode, buildSpellOpts, showToast]
  );

  // Debounced caret-safe auto-check while typing & on mode/dictionary changes
  useEffect(() => {
    if (!ready || !editorRef.current) return;
    if (spellTimerRef.current) window.clearTimeout(spellTimerRef.current);

    if (activeSpellMode === 'off') {
      clearSpellMarks(editorRef.current);
      setSpellIssues([]);
      setIsSpellMarked(false);
      return;
    }

    if (!settings.spellCheckOnType && !isSpellMarked) return;

    spellTimerRef.current = window.setTimeout(() => {
      const el = editorRef.current;
      if (!el || loadedDocIdRef.current !== activeDoc.id) return;
      const issues = markSpellErrorsInDom(el, buildSpellOpts(true));
      setSpellIssues(issues);
      setIsSpellMarked(true);
    }, 1100);

    return () => {
      if (spellTimerRef.current) window.clearTimeout(spellTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready,
    activeDoc.id,
    activeDoc.contentHtml,
    activeSpellMode,
    settings.spellCheckOnType,
    settings.aramaicStrictness,
    customDictSet,
    ignoredDocWordsSet,
    ignoredOnceKeys,
    englishDictReady,
  ]);

  const toggleSpellMarks = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isSpellMarked) {
      clearSpellMarks(el);
      setIsSpellMarked(false);
    } else {
      runSpellCheck(true, false);
    }
  }, [isSpellMarked, runSpellCheck]);

  const handleSetSpellMode = useCallback(
    (mode: SpellMode) => {
      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDoc.id ? { ...d, spellMode: mode } : d))
      );
      if (mode === 'off' && editorRef.current) {
        clearSpellMarks(editorRef.current);
        setSpellIssues([]);
        setIsSpellMarked(false);
      }
      showToast(`Spell-check: ${SPELL_MODE_LABELS[mode]}`);
    },
    [activeDoc.id, showToast]
  );

  const handleAddCustomWord = useCallback(
    (word: string) => {
      const clean = normalizePersonalWord(word);
      if (!clean) return;
      if (!customDictionary.some((w) => normalizePersonalWord(w) === clean)) {
        const next = [...customDictionary, clean].sort((a, b) => a.localeCompare(b));
        setCustomDictionary(next);
      }
      setSpellIssues((prev) => prev.filter((i) => i.clean !== clean));
      if (editorRef.current) {
        editorRef.current
          .querySelectorAll(`mark.spell-err[data-word="${CSS.escape(clean)}"]`)
          .forEach((m) => {
            const p = m.parentNode;
            if (!p) return;
            while (m.firstChild) p.insertBefore(m.firstChild, m);
            p.removeChild(m);
          });
      }
      showToast(`Added "${clean}" to personal dictionary.`);
    },
    [customDictionary, showToast]
  );

  const handleIgnoreSpellWordInDoc = useCallback(
    (cleanWord: string) => {
      const clean = normalizePersonalWord(cleanWord);
      if (!clean) return;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const existing = d.ignoredWords || [];
          if (existing.includes(clean)) return d;
          return { ...d, ignoredWords: [...existing, clean] };
        })
      );
      setSpellIssues((prev) => prev.filter((i) => i.clean !== clean));
      if (editorRef.current) {
        editorRef.current
          .querySelectorAll(`mark.spell-err[data-word="${CSS.escape(clean)}"]`)
          .forEach((m) => {
            const p = m.parentNode;
            if (!p) return;
            while (m.firstChild) p.insertBefore(m.firstChild, m);
            p.removeChild(m);
          });
      }
    },
    [activeDoc.id]
  );

  const handleIgnoreSpellOnce = useCallback((occKey: string, cleanWord: string) => {
    setIgnoredOnceKeys((prev) => {
      const next = new Set(prev);
      next.add(occKey);
      return next;
    });
    if (editorRef.current) {
      const mk = editorRef.current.querySelector(
        `mark.spell-err[data-occ="${CSS.escape(occKey)}"]`
      );
      if (mk && mk.parentNode) {
        while (mk.firstChild) mk.parentNode.insertBefore(mk.firstChild, mk);
        mk.parentNode.removeChild(mk);
      }
    }
    setSpellIssues((prev) =>
      prev
        .map((i) => (i.clean === cleanWord ? { ...i, count: i.count - 1 } : i))
        .filter((i) => i.count > 0)
    );
  }, []);

  const handleJumpToSpellWord = useCallback((cleanWord: string) => {
    const el = editorRef.current;
    if (!el) return;
    const mk = el.querySelector(
      `mark.spell-err[data-word="${CSS.escape(cleanWord)}"]`
    ) as HTMLElement | null;
    if (mk) {
      mk.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const range = document.createRange();
      range.selectNodeContents(mk);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }, []);

  const replaceSingleSpellMark = useCallback(
    (occKey: string, oldWord: string, replacement: string) => {
      const el = editorRef.current;
      if (!el || activeDoc.protected) return;
      const mk = el.querySelector(`mark.spell-err[data-occ="${CSS.escape(occKey)}"]`);
      if (mk && mk.parentNode) {
        mk.parentNode.replaceChild(document.createTextNode(replacement), mk);
        el.normalize();
        commitEditorChange(true);
        if (isSpellMarked) {
          const nextIssues = markSpellErrorsInDom(el, buildSpellOpts(false));
          setSpellIssues(nextIssues);
        }
        showToast(`Replaced "${oldWord}" with "${replacement}"`);
      }
    },
    [activeDoc.protected, buildSpellOpts, commitEditorChange, isSpellMarked, showToast]
  );

  const replaceSpellWord = useCallback(
    (oldWord: string, replacement: string) => {
      const el = editorRef.current;
      if (!el || activeDoc.protected) return;
      const re = new RegExp(escapeRegExp(oldWord), 'g');
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let n: Node | null;
      while ((n = walker.nextNode())) nodes.push(n as Text);
      nodes.forEach((tn) => {
        if (tn.textContent && tn.textContent.includes(oldWord)) {
          tn.textContent = tn.textContent.replace(re, replacement);
        }
      });
      commitEditorChange(true);
      if (isSpellMarked) {
        const nextIssues = markSpellErrorsInDom(el, buildSpellOpts(false));
        setSpellIssues(nextIssues);
      } else {
        setSpellIssues((prev) => prev.filter((i) => i.word !== oldWord));
      }
      showToast(`Replaced "${oldWord}" with "${replacement}"`);
    },
    [activeDoc.protected, buildSpellOpts, commitEditorChange, isSpellMarked, showToast]
  );

  // Live Find & Replace highlighting
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    clearFindHighlights(el);
    if (!findOpen || !findQuery.trim()) {
      setFindMatches(0);
      setFindActiveIdx(0);
      return;
    }

    const flags = findCase ? 'g' : 'gi';
    const re = new RegExp(escapeRegExp(findQuery), flags);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let n: Node | null;
    while ((n = walker.nextNode())) {
      if ((n.textContent || '').trim()) nodes.push(n as Text);
    }

    let count = 0;
    nodes.forEach((tn) => {
      const txt = tn.textContent || '';
      re.lastIndex = 0;
      if (!re.test(txt)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(txt)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        const mk = document.createElement('mark');
        mk.className = 'ktav-find-hl';
        mk.textContent = m[0];
        frag.appendChild(mk);
        count++;
        last = m.index + m[0].length;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      tn.parentNode?.replaceChild(frag, tn);
    });

    setFindMatches(count);
    setFindActiveIdx(0);
    const first = el.querySelector('mark.ktav-find-hl') as HTMLElement | null;
    if (first) {
      first.classList.add('ktav-find-hl-active');
      first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [findOpen, findQuery, findCase, activeDoc.id]);

  const jumpToFindMatch = useCallback((nextIdx: number) => {
    const el = editorRef.current;
    if (!el) return;
    const all = Array.from(el.querySelectorAll('mark.ktav-find-hl')) as HTMLElement[];
    if (!all.length) return;
    all.forEach((m) => m.classList.remove('ktav-find-hl-active'));
    const wrapped = ((nextIdx % all.length) + all.length) % all.length;
    all[wrapped].classList.add('ktav-find-hl-active');
    all[wrapped].scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFindActiveIdx(wrapped);
  }, []);

  // Run macro
  const runMacro = useCallback(
    (macro: KtavMacro) => {
      if (activeDoc.protected) return;
      editorRef.current?.focus();
      for (const act of macro.actions) {
        if (act.type === 'exec' && act.command) {
          document.execCommand(act.command, false, act.value);
        } else if (act.type === 'text' && act.value) {
          document.execCommand('insertHTML', false, `<p dir="${activeDoc.direction}">${act.value.replace(/</g, '&lt;')}</p>`);
        } else if (act.type === 'heading' && act.value) {
          document.execCommand('formatBlock', false, `<${act.value}>`);
        } else if (act.type === 'separator') {
          document.execCommand('insertHTML', false, '<hr/>');
        } else if (act.type === 'page_break') {
          document.execCommand('insertHTML', false, '<hr class="ktav-page-break"/>');
        } else if (act.type === 'hebrew_date') {
          document.execCommand('insertHTML', false, `<p dir="rtl">${formatHebrewDate()}</p>`);
        } else if (act.type === 'date') {
          document.execCommand('insertHTML', false, `<p dir="ltr">${formatGregorianDate()}</p>`);
        } else if (act.type === 'direction' && (act.value === 'rtl' || act.value === 'ltr')) {
          handleSetParagraphDir(act.value);
        }
      }
      commitEditorChange(true);
      showToast(`Ran macro: ${macro.name}`);
    },
    [activeDoc.direction, activeDoc.protected, commitEditorChange, handleSetParagraphDir, showToast]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'F11') {
        e.preventDefault();
        setIsReadMode((r) => !r);
        return;
      }
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        if (e.shiftKey) void handleExport('docx', true);
        else void persistNow().then(() => showToast('Workspace saved locally.'));
      } else if (k === 'o') {
        e.preventDefault();
        void handleOpenFile();
      } else if (k === 'n') {
        e.preventDefault();
        const doc = createNewDocument({ direction: settings.defaultDirection });
        setDocuments((prev) => [...prev, doc]);
        setActiveDocId(doc.id);
      } else if (k === 'p') {
        e.preventDefault();
        void KtavHost.printDocument();
      } else if (k === 'f') {
        if (e.altKey) {
          e.preventDefault();
          handleInsertFootnote();
        } else {
          e.preventDefault();
          setFindOpen(true);
          setFindShowReplace(false);
        }
      } else if (k === 'h') {
        e.preventDefault();
        setFindOpen(true);
        setFindShowReplace(true);
      } else if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      } else if (k === 'r' && e.shiftKey) {
        e.preventDefault();
        handleSetParagraphDir('rtl');
      } else if (k === 'l' && e.shiftKey) {
        e.preventDefault();
        handleSetParagraphDir('ltr');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleExport,
    handleInsertFootnote,
    handleOpenFile,
    handleRedo,
    handleSetParagraphDir,
    handleUndo,
    persistNow,
    settings.defaultDirection,
    showToast,
  ]);

  // Dismiss context menu on click
  useEffect(() => {
    if (!ctxMenu) return;
    const hide = () => setCtxMenu(null);
    document.addEventListener('mousedown', hide);
    return () => document.removeEventListener('mousedown', hide);
  }, [ctxMenu]);

  // Page dimensions
  const pageWidthPx = activeDoc.pageSize === 'Letter' ? 816 : 794;
  const marginPadPx =
    activeDoc.margins === 'narrow' ? 48 : activeDoc.margins === 'wide' ? 112 : 76;

  const closingDoc = closingDocId ? documents.find((d) => d.id === closingDocId) : null;

  return (
    <div
      className={`h-full w-full flex flex-col bg-desk text-ink ${
        settings.darkPaper ? 'ktav-dark-paper' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (!file) return;
        if (file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              handleInsertHtml(
                `<img src="${reader.result}" alt="${file.name.replace(/"/g, '&quot;')}" style="width:65%;" />`
              );
              showToast(`Inserted image: ${file.name}`);
            }
          };
          reader.readAsDataURL(file);
        } else {
          const res = await KtavHost.readDroppedFile(file);
          await handleLoadedFile(res);
        }
      }}
    >
      {/* Top Bar */}
      <TopBar
        doc={activeDoc}
        format={format}
        settings={settings}
        resolvedDark={resolvedDark}
        activeDrawer={activeDrawer}
        isReadMode={isReadMode}
        isFormatPainter={isFormatPainter}
        isRecordingMacro={isRecordingMacro}
        isTrackChanges={isTrackChanges}
        isSpellMarked={isSpellMarked}
        clips={clips}
        canUndo={canUndo}
        canRedo={canRedo}
        onExec={handleExec}
        onSetFont={handleSetFont}
        onSetFontSizePt={handleSetFontSizePt}
        onSetBlock={handleSetBlock}
        onSetParagraphDir={handleSetParagraphDir}
        onSetDocDir={(dir) => {
          setDocuments((prev) =>
            prev.map((d) => (d.id === activeDoc.id ? { ...d, direction: dir, dirty: true } : d))
          );
          showToast(`Document direction set to ${dir.toUpperCase()}`);
        }}
        onSetLineHeight={handleSetLineHeight}
        onIndent={handleIndent}
        onClearFormat={() => handleExec('removeFormat')}
        onToggleFormatPainter={() => {
          if (isFormatPainter) {
            setIsFormatPainter(false);
            paintedStyleRef.current = null;
          } else {
            paintedStyleRef.current = {
              bold: format.bold,
              italic: format.italic,
              underline: format.underline,
              color: format.foreColor,
              font: format.fontName,
              size: format.fontSizePt,
            };
            setIsFormatPainter(true);
            showToast('Format Painter active — select text to apply.');
          }
        }}
        onInsertText={handleInsertText}
        onInsertImage={handleInsertImage}
        onInsertFootnote={handleInsertFootnote}
        onInsertEndnote={handleInsertEndnote}
        onInsertPageBreak={() =>
          handleInsertHtml(`<hr class="ktav-page-break"/><p dir="${activeDoc.direction}"><br></p>`)
        }
        onInsertRule={() =>
          handleInsertHtml(`<hr/><p dir="${activeDoc.direction}"><br></p>`)
        }
        onInsertToc={handleInsertToc}
        onInsertHebrewDate={() => handleInsertText(formatHebrewDate())}
        onInsertDate={() => handleInsertText(formatGregorianDate())}
        onPastePlain={async () => {
          try {
            const text = await navigator.clipboard.readText();
            if (text) handleInsertText(text);
          } catch {
            showToast('Use Ctrl+Shift+V to paste plain text.');
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onNewDoc={() => {
          const doc = createNewDocument({ direction: settings.defaultDirection });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
        }}
        onNewWindow={async () => {
          const ok = await KtavHost.openNewWindow();
          if (!ok) showToast('Multiple native windows are supported in the Windows desktop build.');
        }}
        onOpenFile={() => void handleOpenFile()}
        onSaveWorkspace={() =>
          void persistNow().then(() => showToast('Workspace saved locally.'))
        }
        onExport={(fmt, force) => void handleExport(fmt, force)}
        onCreateBackup={async () => {
          const html = editorRef.current
            ? getCleanEditorHtml(editorRef.current)
            : activeDoc.contentHtml;
          const snap: BackupSnapshot = {
            id: `bak_${Date.now()}`,
            docId: activeDoc.id,
            title: activeDoc.title,
            contentHtml: html,
            savedAt: Date.now(),
            reason: 'manual',
            wordCount: countDocumentStats(html).words,
          };
          await KtavHost.saveBackup(snap);
          setBackups(await KtavHost.loadBackups());
          showToast('Backup snapshot created.');
        }}
        onSaveToArchive={() => {
          const html = editorRef.current
            ? getCleanEditorHtml(editorRef.current)
            : activeDoc.contentHtml;
          const entry: ArchiveEntry = {
            id: `arc_${Date.now()}`,
            title: activeDoc.title,
            contentHtml: html,
            direction: activeDoc.direction,
            tags: [...activeDoc.tags],
            archivedAt: Date.now(),
            wordCount: countDocumentStats(html).words,
          };
          setArchive((prev) => [entry, ...prev].slice(0, 100));
          showToast(`Archived: ${activeDoc.title}`);
        }}
        onPrint={() => void KtavHost.printDocument()}
        onOpenFind={(withReplace) => {
          setFindOpen(true);
          setFindShowReplace(Boolean(withReplace));
        }}
        onOpenDialog={(kind) => setActiveDialog(kind)}
        onToggleDrawer={(drawer) => {
          setActiveDrawer((prev) => {
            const next = prev === drawer ? null : drawer;
            if (next === 'spellcheck') {
              setTimeout(() => runSpellCheck(false), 30);
            }
            return next;
          });
        }}
        onToggleExtendedBar={() =>
          setSettings((s) => ({ ...s, showExtendedBar: !s.showExtendedBar }))
        }
        onToggleTheme={() =>
          setSettings((s) => ({ ...s, theme: resolvedDark ? 'light' : 'dark' }))
        }
        onToggleDarkPaper={() => setSettings((s) => ({ ...s, darkPaper: !s.darkPaper }))}
        onToggleReadMode={() => setIsReadMode((r) => !r)}
        onToggleSpellMarks={toggleSpellMarks}
        onSetSpellMode={handleSetSpellMode}
        onToggleAutoSpell={() => {
          setSettings((s) => {
            const next = !s.spellCheckOnType;
            showToast(next ? 'Auto spell-check enabled.' : 'Auto spell-check paused.');
            return { ...s, spellCheckOnType: next };
          });
        }}
        onToggleTrackChanges={() => {
          setIsTrackChanges((t) => {
            showToast(!t ? 'Track Changes enabled.' : 'Track Changes paused.');
            return !t;
          });
        }}
        onToggleProtected={() => {
          setDocuments((prev) =>
            prev.map((d) => (d.id === activeDoc.id ? { ...d, protected: !d.protected } : d))
          );
        }}
        onToggleRecordMacro={() => {
          if (isRecordingMacro) {
            setIsRecordingMacro(false);
            const steps = [...recordedActionsRef.current];
            recordedActionsRef.current = [];
            if (steps.length > 0) {
              const next: KtavMacro = {
                id: `mac_${Date.now()}`,
                name: `Recorded Macro ${macros.length + 1}`,
                actions: steps,
                createdAt: Date.now(),
              };
              setMacros((prev) => [next, ...prev]);
              showToast(`Saved "${next.name}" (${steps.length} steps).`);
            } else {
              showToast('Macro recording stopped (no steps captured).');
            }
          } else {
            recordedActionsRef.current = [];
            setIsRecordingMacro(true);
            showToast('Recording macro…');
          }
        }}
        onAddComment={() => setActiveDrawer('comments')}
        onAcceptAllChanges={() => {
          const el = editorRef.current;
          if (!el || activeDoc.protected) return;
          el.querySelectorAll('del.ktav-del').forEach((d) => d.remove());
          el.querySelectorAll('ins.ktav-ins').forEach((ins) => {
            const p = ins.parentNode;
            if (!p) return;
            while (ins.firstChild) p.insertBefore(ins.firstChild, ins);
            p.removeChild(ins);
          });
          commitEditorChange(true);
          showToast('Accepted all tracked changes.');
        }}
        onRejectAllChanges={() => {
          const el = editorRef.current;
          if (!el || activeDoc.protected) return;
          el.querySelectorAll('ins.ktav-ins').forEach((i) => i.remove());
          el.querySelectorAll('del.ktav-del').forEach((del) => {
            const p = del.parentNode;
            if (!p) return;
            while (del.firstChild) p.insertBefore(del.firstChild, del);
            p.removeChild(del);
          });
          commitEditorChange(true);
          showToast('Rejected all tracked changes.');
        }}
        onZoomChange={(z) => setSettings((s) => ({ ...s, zoom: Math.max(50, Math.min(200, z)) }))}
        onTableAction={handleTableAction}
      />

      {/* Document Tab Bar */}
      {!isReadMode && (
        <div className="ktav-no-print h-8.5 bg-surface-subtle border-b border-line px-2 flex items-center gap-1 overflow-x-auto select-none shrink-0">
          {documents.map((d) => {
            const isActive = d.id === activeDoc.id;
            const isRenaming = renamingDocId === d.id;
            return (
              <div
                key={d.id}
                onClick={() => switchTab(d.id)}
                onDoubleClick={() => {
                  setRenamingDocId(d.id);
                  setRenameDraft(d.title);
                }}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    requestCloseTab(d.id);
                  }
                }}
                title={`${d.title}${d.dirty ? ' (unsaved)' : ''} — double-click to rename`}
                className={`group h-7 max-w-56 px-2.5 rounded-t border border-b-0 flex items-center gap-1.5 text-[12px] cursor-pointer transition-colors shrink-0 ${
                  isActive
                    ? 'bg-surface border-line text-ink font-medium translate-y-px'
                    : 'bg-transparent border-transparent text-muted hover:text-ink hover:bg-surface/60'
                }`}
              >
                {isRenaming ? (
                  <input
                    type="text"
                    value={renameDraft}
                    dir="auto"
                    autoFocus
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => {
                      const clean = renameDraft.trim() || 'Untitled Document';
                      setDocuments((prev) =>
                        prev.map((x) => (x.id === d.id ? { ...x, title: clean, dirty: true } : x))
                      );
                      setRenamingDocId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setRenamingDocId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-32 bg-surface-subtle px-1 rounded text-[12px] text-ink outline-none border border-accent"
                  />
                ) : (
                  <span dir="auto" className="truncate">
                    {d.title}
                  </span>
                )}
                {d.dirty && !isRenaming && (
                  <span className="text-[10px] text-accent shrink-0" aria-label="Unsaved">
                    *
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    requestCloseTab(d.id);
                  }}
                  className="w-4 h-4 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle opacity-60 group-hover:opacity-100 shrink-0"
                  aria-label={`Close ${d.title}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              const doc = createNewDocument({ direction: settings.defaultDirection });
              setDocuments((prev) => [...prev, doc]);
              setActiveDocId(doc.id);
            }}
            className="w-6 h-6 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface shrink-0 ms-0.5"
            title="New Document Tab (Ctrl+N)"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Crash Recovery Banner */}
      {recoveryBanner && (
        <div className="ktav-no-print px-4 py-2 bg-accent-soft border-b border-line flex items-center justify-between gap-3 text-[12px]">
          <span className="text-ink">
            Ktav detected an unexpected previous shutdown. Restore the last autosaved session ({recoveryBanner.documents.length}{' '}
            {recoveryBanner.documents.length === 1 ? 'document' : 'documents'})?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDocuments(recoveryBanner.documents);
                loadedDocIdRef.current = null;
                setActiveDocId(
                  recoveryBanner.activeDocId || recoveryBanner.documents[0].id
                );
                setRecoveryBanner(null);
                showToast('Recovered previous session.');
              }}
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded bg-accent text-white font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryBanner(null);
                void KtavHost.clearRecovery();
              }}
              className="px-2.5 h-7 rounded border border-line text-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {activeDrawer && !isReadMode && (
          <SideDrawer
            kind={activeDrawer}
            activeDoc={activeDoc}
            allDocs={documents}
            outline={outline}
            stickyNotes={stickyNotes}
            comments={comments}
            archive={archive}
            backups={backups}
            clips={clips}
            spellIssues={spellIssues}
            isSpellMarked={isSpellMarked}
            spellCheckOnType={settings.spellCheckOnType}
            aramaicStrictness={settings.aramaicStrictness}
            customDictionary={customDictionary}
            onClose={() => setActiveDrawer(null)}
            onJumpToHeading={(idx) => {
              const hs = editorRef.current?.querySelectorAll('h1, h2, h3');
              const target = hs?.[idx] as HTMLElement | undefined;
              target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            onInsertToc={handleInsertToc}
            onUpdateTags={(tags) => {
              setDocuments((prev) =>
                prev.map((d) => (d.id === activeDoc.id ? { ...d, tags, dirty: true } : d))
              );
            }}
            onAddNote={(title, body, color) => {
              setStickyNotes((prev) => [
                { id: `note_${Date.now()}`, title, body, color, pinned: false, updatedAt: Date.now() },
                ...prev,
              ]);
            }}
            onUpdateNote={(note) =>
              setStickyNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)))
            }
            onDeleteNote={(id) =>
              setStickyNotes((prev) => prev.filter((n) => n.id !== id))
            }
            onAddComment={(text) => {
              const sel = window.getSelection();
              const anchorText = sel?.toString().trim().slice(0, 80) || '';
              const next: DocComment = {
                id: `cm_${Date.now()}`,
                docId: activeDoc.id,
                anchorText,
                author: settings.authorName || 'Author',
                text,
                createdAt: Date.now(),
                resolved: false,
              };
              if (anchorText && sel && sel.rangeCount && editorRef.current?.contains(sel.anchorNode)) {
                const range = sel.getRangeAt(0);
                try {
                  const mark = document.createElement('mark');
                  mark.className = 'ktav-comment-ref';
                  mark.dataset.commentId = next.id;
                  range.surroundContents(mark);
                  commitEditorChange(true);
                } catch {
                  // Multi-block selection: attach comment without wrapping DOM
                }
              }
              setComments((prev) => [next, ...prev]);
              showToast('Comment added.');
            }}
            onToggleResolveComment={(id) =>
              setComments((prev) =>
                prev.map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c))
              )
            }
            onDeleteComment={(id) => {
              setComments((prev) => prev.filter((c) => c.id !== id));
              const mk = editorRef.current?.querySelector(`mark[data-comment-id="${id}"]`);
              if (mk && mk.parentNode) {
                while (mk.firstChild) mk.parentNode.insertBefore(mk.firstChild, mk);
                mk.parentNode.removeChild(mk);
                commitEditorChange(true);
              }
            }}
            onSetSpellMode={handleSetSpellMode}
            onToggleAutoSpell={() =>
              setSettings((s) => ({ ...s, spellCheckOnType: !s.spellCheckOnType }))
            }
            onSetAramaicStrictness={(val: AramaicStrictness) => {
              setSettings((s) => ({ ...s, aramaicStrictness: val }));
              showToast(
                val === 'conservative'
                  ? 'Aramaic strictness: Conservative'
                  : 'Aramaic strictness: Standard'
              );
            }}
            onRunSpellCheck={() => runSpellCheck(true, false)}
            onToggleSpellMarks={toggleSpellMarks}
            onJumpToSpellWord={handleJumpToSpellWord}
            onReplaceSpellWord={replaceSpellWord}
            onAddCustomWord={handleAddCustomWord}
            onRemoveCustomWord={(word) =>
              setCustomDictionary((prev) => prev.filter((w) => w !== word))
            }
            onIgnoreSpellWord={handleIgnoreSpellWordInDoc}
            onClearIgnoredWords={() => {
              setDocuments((prev) =>
                prev.map((d) => (d.id === activeDoc.id ? { ...d, ignoredWords: [] } : d))
              );
              setIgnoredOnceKeys(new Set());
              showToast('Restored ignored words for this document.');
            }}
            onSaveToArchive={() => {
              const html = editorRef.current
                ? getCleanEditorHtml(editorRef.current)
                : activeDoc.contentHtml;
              setArchive((prev) => [
                {
                  id: `arc_${Date.now()}`,
                  title: activeDoc.title,
                  contentHtml: html,
                  direction: activeDoc.direction,
                  tags: [...activeDoc.tags],
                  archivedAt: Date.now(),
                  wordCount: countDocumentStats(html).words,
                },
                ...prev,
              ]);
              showToast(`Archived: ${activeDoc.title}`);
            }}
            onRestoreArchive={(entry) => {
              const doc = createNewDocument({
                title: entry.title,
                contentHtml: entry.contentHtml,
                direction: entry.direction,
                tags: [...entry.tags],
                dirty: false,
              });
              setDocuments((prev) => [...prev, doc]);
              setActiveDocId(doc.id);
              showToast(`Opened archived copy: ${entry.title}`);
            }}
            onDeleteArchive={(id) => setArchive((prev) => prev.filter((a) => a.id !== id))}
            onCreateBackup={async () => {
              const html = editorRef.current
                ? getCleanEditorHtml(editorRef.current)
                : activeDoc.contentHtml;
              await KtavHost.saveBackup({
                id: `bak_${Date.now()}`,
                docId: activeDoc.id,
                title: activeDoc.title,
                contentHtml: html,
                savedAt: Date.now(),
                reason: 'manual',
                wordCount: countDocumentStats(html).words,
              });
              setBackups(await KtavHost.loadBackups());
              showToast('Backup snapshot created.');
            }}
            onRestoreBackup={(snap) => {
              const doc = createNewDocument({
                title: `${snap.title} (Restored)`,
                contentHtml: snap.contentHtml,
                dirty: true,
              });
              setDocuments((prev) => [...prev, doc]);
              setActiveDocId(doc.id);
              showToast('Backup restored in a new tab.');
            }}
            onDeleteBackup={async (id) => {
              await KtavHost.deleteBackup(id);
              setBackups(await KtavHost.loadBackups());
            }}
            onSwitchDoc={(id) => switchTab(id)}
            onInsertText={handleInsertText}
          />
        )}

        {/* Centered Document Paper Field */}
        <main
          ref={scrollRef}
          className="ktav-print-area flex-1 overflow-auto py-8 px-6 flex flex-col items-center relative"
          onClick={(e) => {
            if (e.target === e.currentTarget && selectedImg) {
              selectedImg.classList.remove('ktav-img-selected');
              setSelectedImg(null);
            }
          }}
        >
          {/* Subtle floating Exit Focus trigger in Focus / Read mode */}
          {isReadMode && (
            <button
              type="button"
              onClick={() => setIsReadMode(false)}
              title="Exit Focus Mode (F11)"
              className="ktav-no-print fixed top-3 right-4 z-30 h-7 px-2.5 inline-flex items-center gap-1.5 rounded bg-surface/90 border border-line shadow-xs text-[11.5px] text-muted hover:text-ink hover:bg-surface transition-colors whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit Focus</span>
            </button>
          )}

          {/* Floating image resize bar when an inline image is selected */}
          {selectedImg && !activeDoc.protected && (
            <div className="ktav-no-print sticky top-2 z-20 mb-3 px-3 py-1.5 bg-surface border border-line rounded-md shadow-md flex items-center gap-3 text-[12px]">
              <span className="text-muted">Image width</span>
              <input
                type="range"
                min={15}
                max={100}
                value={selectedImgWidthPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setSelectedImgWidthPct(pct);
                  selectedImg.style.width = `${pct}%`;
                  selectedImg.style.height = 'auto';
                  commitEditorChange(true);
                }}
                className="w-28"
              />
              <span className="tabular-nums w-9 text-right">{selectedImgWidthPct}%</span>
              <button
                type="button"
                onClick={() => {
                  selectedImg.style.display = 'block';
                  selectedImg.style.margin = '0.75em auto';
                  commitEditorChange(true);
                }}
                className="text-muted hover:text-ink"
              >
                Center
              </button>
              <button
                type="button"
                onClick={() => {
                  selectedImg.remove();
                  setSelectedImg(null);
                  commitEditorChange(true);
                }}
                className="text-danger hover:underline"
              >
                Remove
              </button>
            </div>
          )}

          {/* Paper Canvas */}
          <div
            style={{
              width: `${Math.round((pageWidthPx * settings.zoom) / 100)}px`,
              minHeight: `${Math.round((1123 * settings.zoom) / 100)}px`,
            }}
            className="shrink-0"
          >
            <div
              ref={editorRef}
              contentEditable={!activeDoc.protected}
              suppressContentEditableWarning
              spellCheck={false}
              dir={activeDoc.direction}
              lang={activeDoc.direction === 'rtl' ? 'he' : 'en'}
              aria-label="Document writing canvas"
              className={`ktav-editor border border-line rounded-[2px] ${
                activeDoc.pageBorder ? 'ktav-page-border' : ''
              }`}
              style={{
                width: `${pageWidthPx}px`,
                minHeight: '1123px',
                padding: `${marginPadPx}px`,
                fontFamily: settings.defaultFont,
                fontSize: `${settings.defaultFontSizePt}pt`,
                lineHeight: settings.defaultLineHeight,
                transform: settings.zoom === 100 ? undefined : `scale(${settings.zoom / 100})`,
                transformOrigin: 'top left',
              }}
              onInput={() => commitEditorChange(true)}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                // Handle cross-document links
                const anchor = target.closest('a') as HTMLAnchorElement | null;
                if (anchor) {
                  const refDocId = anchor.dataset.ktavDoc;
                  if (refDocId) {
                    e.preventDefault();
                    const found = documents.find((d) => d.id === refDocId);
                    if (found) switchTab(found.id);
                    else showToast('Referenced tab is currently closed.');
                    return;
                  }
                }
                // Handle image selection for resizing
                if (target.tagName === 'IMG') {
                  editorRef.current
                    ?.querySelectorAll('img.ktav-img-selected')
                    .forEach((i) => i.classList.remove('ktav-img-selected'));
                  const img = target as HTMLImageElement;
                  img.classList.add('ktav-img-selected');
                  setSelectedImg(img);
                  const wStr = img.style.width;
                  setSelectedImgWidthPct(wStr.endsWith('%') ? parseInt(wStr, 10) || 65 : 65);
                } else if (selectedImg) {
                  selectedImg.classList.remove('ktav-img-selected');
                  setSelectedImg(null);
                }
                // Apply Format Painter if active
                if (isFormatPainter && paintedStyleRef.current) {
                  const ps = paintedStyleRef.current;
                  const sel = window.getSelection();
                  if (sel && !sel.isCollapsed) {
                    if (ps.bold !== document.queryCommandState('bold')) document.execCommand('bold');
                    if (ps.italic !== document.queryCommandState('italic'))
                      document.execCommand('italic');
                    if (ps.underline !== document.queryCommandState('underline'))
                      document.execCommand('underline');
                    document.execCommand('foreColor', false, ps.color);
                    commitEditorChange(true);
                  }
                  setIsFormatPainter(false);
                  paintedStyleRef.current = null;
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && !activeDoc.protected) {
                  e.preventDefault();
                  document.execCommand('insertText', false, '\u00a0\u00a0\u00a0\u00a0');
                }
                if (isTrackChanges && !activeDoc.protected && e.key === 'Backspace') {
                  const sel = window.getSelection();
                  if (sel && sel.rangeCount && !sel.isCollapsed) {
                    e.preventDefault();
                    const txt = sel.toString().replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    document.execCommand('insertHTML', false, `<del class="ktav-del">${txt}</del>`);
                    commitEditorChange(true);
                  }
                }
              }}
              onPaste={(e) => {
                if (activeDoc.protected) {
                  e.preventDefault();
                  return;
                }
                const htmlData = e.clipboardData.getData('text/html');
                if (htmlData) {
                  e.preventDefault();
                  document.execCommand('insertHTML', false, sanitizeImportedHtml(htmlData));
                  commitEditorChange(true);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const target = e.target as HTMLElement;
                const spellEl = target.closest('mark.spell-err') as HTMLElement | null;
                const spellWord = spellEl ? spellEl.textContent || null : null;
                const spellClean = spellEl?.dataset.word || null;
                const spellLang = (spellEl?.dataset.lang as SpellLanguage | undefined) || null;
                const spellOccKey = spellEl?.dataset.occ || null;
                const spellSuggestions =
                  spellWord && spellLang
                    ? getSuggestions(spellWord, spellLang, customDictSet, 5)
                    : [];
                const inTable = Boolean(target.closest('td, th, table'));
                setCtxMenu({
                  x: Math.min(e.clientX, window.innerWidth - 230),
                  y: Math.min(e.clientY, window.innerHeight - 320),
                  spellWord,
                  spellClean,
                  spellLang,
                  spellOccKey,
                  spellSuggestions,
                  inTable,
                });
              }}
            />
          </div>
        </main>

        {/* Drag & Drop File Overlay */}
        {isDragOver && (
          <div className="ktav-no-print absolute inset-0 z-40 bg-accent/10 border-2 border-dashed border-accent flex items-center justify-center pointer-events-none">
            <div className="bg-surface border border-line rounded-md px-5 py-3 shadow-lg flex items-center gap-2.5 text-sm font-medium text-ink">
              <Upload className="w-4 h-4 text-accent" />
              <span>Drop .docx, .ktav, .html, .txt, or image to open</span>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Bottom Status Bar (unboxed text metadata with · separators) */}
      <footer className="ktav-no-print h-7 bg-surface border-t border-line px-3 flex items-center justify-between text-[11.5px] text-muted select-none shrink-0">
        <div className="flex items-center gap-2 min-w-0 truncate tabular-nums">
          <span className={saveStatus === 'Saved' ? 'text-muted' : 'text-accent font-medium'}>
            {saveStatus}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {stats.pages} {stats.pages === 1 ? 'page' : 'pages'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{stats.words.toLocaleString()} words</span>
          <span aria-hidden="true">·</span>
          <span className="hidden sm:inline">{stats.chars.toLocaleString()} characters</span>
          {isTrackChanges && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-accent">Tracking changes</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <button
            type="button"
            onClick={() => {
              setActiveDrawer((prev) => {
                const next = prev === 'spellcheck' ? null : 'spellcheck';
                if (next === 'spellcheck') setTimeout(() => runSpellCheck(false, true), 30);
                return next;
              });
            }}
            className="hover:text-ink transition-colors whitespace-nowrap"
            title="Open Spell-Check language & review panel"
          >
            Spell: {activeSpellMode === 'auto' ? 'Auto' : activeSpellMode === 'he' ? 'Hebrew' : activeSpellMode === 'arc' ? 'Aramaic' : activeSpellMode === 'en' ? 'English' : 'Off'}
            {activeSpellMode !== 'off' && spellIssues.length > 0 ? ` (${spellIssues.length})` : ''}
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => handleSetParagraphDir(format.direction === 'rtl' ? 'ltr' : 'rtl')}
            className="hover:text-ink transition-colors whitespace-nowrap"
            title="Toggle current paragraph direction"
          >
            {format.direction === 'rtl' ? 'RTL (Hebrew)' : 'LTR (English)'}
          </button>
          <span aria-hidden="true">·</span>
          <span>{activeDoc.pageSize}</span>
          <span aria-hidden="true">·</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, zoom: Math.max(50, s.zoom - 10) }))
              }
              className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-surface-subtle hover:text-ink"
              aria-label="Zoom out"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setSettings((s) => ({ ...s, zoom: 100 }))}
              className="w-9 text-center hover:text-ink"
              title="Reset zoom to 100%"
            >
              {settings.zoom}%
            </button>
            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, zoom: Math.min(200, s.zoom + 10) }))
              }
              className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-surface-subtle hover:text-ink"
              aria-label="Zoom in"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </footer>

      {/* Custom Right-Click Context Menu */}
      {ctxMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="ktav-no-print fixed z-50 w-52 bg-surface border border-line rounded-md shadow-lg py-1 text-[12px]"
        >
          {ctxMenu.spellWord && (
            <>
              <div className="px-3 py-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                <span>{ctxMenu.spellLang ? SPELL_LANG_SHORT[ctxMenu.spellLang] : 'Spelling'}</span>
                <span
                  dir={ctxMenu.spellLang === 'en' ? 'ltr' : 'rtl'}
                  className="truncate max-w-28 text-ink/80"
                >
                  {ctxMenu.spellWord}
                </span>
              </div>
              {ctxMenu.spellSuggestions.length > 0 ? (
                ctxMenu.spellSuggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    dir={ctxMenu.spellLang === 'en' ? 'ltr' : 'rtl'}
                    onClick={() => {
                      if (ctxMenu.spellOccKey) {
                        replaceSingleSpellMark(ctxMenu.spellOccKey, ctxMenu.spellWord!, sug);
                      } else {
                        replaceSpellWord(ctxMenu.spellWord!, sug);
                      }
                      setCtxMenu(null);
                    }}
                    className={`w-full px-3 py-1.5 font-semibold text-accent hover:bg-surface-subtle ${
                      ctxMenu.spellLang === 'en' ? 'text-left' : 'text-right'
                    }`}
                  >
                    {sug}
                  </button>
                ))
              ) : (
                <div className="px-3 py-1 text-[11px] text-muted italic">No suggestions</div>
              )}
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                onClick={() => {
                  handleAddCustomWord(ctxMenu.spellClean || ctxMenu.spellWord!);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
              >
                Add to Personal Dictionary
              </button>
              {ctxMenu.spellOccKey && (
                <button
                  type="button"
                  onClick={() => {
                    handleIgnoreSpellOnce(
                      ctxMenu.spellOccKey!,
                      ctxMenu.spellClean || normalizePersonalWord(ctxMenu.spellWord!)
                    );
                    setCtxMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
                >
                  Ignore Once
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleIgnoreSpellWordInDoc(ctxMenu.spellClean || ctxMenu.spellWord!);
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
              >
                Ignore Throughout Document
              </button>
              <div className="my-1 border-t border-line" />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              handleExec('cut');
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Cut
          </button>
          <button
            type="button"
            onClick={() => {
              handleExec('copy');
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={async () => {
              setCtxMenu(null);
              try {
                const t = await navigator.clipboard.readText();
                if (t) handleInsertText(t);
              } catch {
                showToast('Press Ctrl+Shift+V to paste plain text.');
              }
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Paste Plain Text
          </button>
          <div className="my-1 border-t border-line" />
          <button
            type="button"
            onClick={() => {
              handleSetParagraphDir('rtl');
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Paragraph RTL (Hebrew)
          </button>
          <button
            type="button"
            onClick={() => {
              handleSetParagraphDir('ltr');
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Paragraph LTR (English)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveDrawer('comments');
              setCtxMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
          >
            Add Comment…
          </button>
          {ctxMenu.inTable && (
            <>
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                onClick={() => {
                  handleTableAction('addRow');
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
              >
                Insert Row Below
              </button>
              <button
                type="button"
                onClick={() => {
                  handleTableAction('addCol');
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-ink hover:bg-surface-subtle"
              >
                Insert Column
              </button>
              <button
                type="button"
                onClick={() => {
                  handleTableAction('delRow');
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-danger hover:bg-danger-soft"
              >
                Delete Row
              </button>
            </>
          )}
        </div>
      )}

      {/* Floating Find & Replace */}
      {findOpen && (
        <FindReplaceBar
          showReplace={findShowReplace}
          query={findQuery}
          replacement={findReplace}
          caseSensitive={findCase}
          matchCount={findMatches}
          activeMatch={findActiveIdx}
          onQueryChange={setFindQuery}
          onReplacementChange={setFindReplace}
          onToggleCase={() => setFindCase((c) => !c)}
          onToggleReplace={() => setFindShowReplace((r) => !r)}
          onPrev={() => jumpToFindMatch(findActiveIdx - 1)}
          onNext={() => jumpToFindMatch(findActiveIdx + 1)}
          onReplaceOne={() => {
            const el = editorRef.current;
            if (!el || activeDoc.protected) return;
            const active = el.querySelector('mark.ktav-find-hl-active');
            if (!active) return;
            active.replaceWith(document.createTextNode(findReplace));
            commitEditorChange(true);
            const remaining = el.querySelectorAll('mark.ktav-find-hl').length;
            setFindMatches(remaining);
            if (remaining > 0) jumpToFindMatch(findActiveIdx);
          }}
          onReplaceAll={() => {
            const el = editorRef.current;
            if (!el || activeDoc.protected) return;
            const marks = Array.from(el.querySelectorAll('mark.ktav-find-hl'));
            marks.forEach((m) => m.replaceWith(document.createTextNode(findReplace)));
            el.normalize();
            commitEditorChange(true);
            setFindMatches(0);
            showToast(`Replaced ${marks.length} occurrences.`);
          }}
          onClose={() => {
            setFindOpen(false);
            if (editorRef.current) clearFindHighlights(editorRef.current);
          }}
        />
      )}

      {/* Modals */}
      {activeDialog === 'templates' && (
        <TemplatesDialog
          onSelect={(title, html, direction) => {
            const doc = createNewDocument({ title, contentHtml: html, direction, dirty: true });
            setDocuments((prev) => [...prev, doc]);
            setActiveDocId(doc.id);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'table' && (
        <TableDialog
          defaultDir={activeDoc.direction}
          onInsert={(rows, cols, headerRow, dir) => {
            const trs: string[] = [];
            for (let r = 0; r < rows; r++) {
              const cellTag = headerRow && r === 0 ? 'th' : 'td';
              const cells = Array.from({ length: cols })
                .map(() => `<${cellTag}><br></${cellTag}>`)
                .join('');
              trs.push(`<tr>${cells}</tr>`);
            }
            handleInsertHtml(`<table dir="${dir}"><tbody>${trs.join('')}</tbody></table><p dir="${dir}"><br></p>`);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'link' && (
        <LinkDialog
          openDocs={documents}
          onInsertUrl={(url, label) => {
            const safeUrl = url.replace(/"/g, '&quot;');
            const safeLbl = label.replace(/</g, '&lt;');
            handleInsertHtml(`<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#1f4b7a;text-decoration:underline;">${safeLbl}</a>`);
          }}
          onInsertDocRef={(docId, label) => {
            const safeLbl = label.replace(/</g, '&lt;');
            handleInsertHtml(`<a href="#doc-${docId}" data-ktav-doc="${docId}" style="color:#1f4b7a;text-decoration:underline;">${safeLbl}</a>`);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'paragraph' && (
        <PageSetupDialog
          doc={activeDoc}
          settings={settings}
          onApply={(docPatch, settingsPatch) => {
            setDocuments((prev) =>
              prev.map((d) => (d.id === activeDoc.id ? { ...d, ...docPatch, dirty: true } : d))
            );
            setSettings((prev) => ({ ...prev, ...settingsPatch }));
            showToast('Page setup updated.');
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'macros' && (
        <MacrosDialog
          macros={macros}
          keybindings={settings.keybindings}
          isRecording={isRecordingMacro}
          onToggleRecord={() => {
            setIsRecordingMacro((r) => !r);
            recordedActionsRef.current = [];
          }}
          onRunMacro={runMacro}
          onDeleteMacro={(id) => setMacros((p) => p.filter((m) => m.id !== id))}
          onAddTextMacro={(name, lines) => {
            const actions: MacroAction[] = lines
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
              .map((line): MacroAction => {
                if (line === 'hebrew_date') return { type: 'hebrew_date' };
                if (line === 'date') return { type: 'date' };
                if (line === 'separator') return { type: 'separator' };
                if (line === 'page_break') return { type: 'page_break' };
                if (line.startsWith('h1:')) return { type: 'text', value: line.slice(3).trim() };
                if (line.startsWith('h2:')) return { type: 'text', value: line.slice(3).trim() };
                if (line.startsWith('text:')) return { type: 'text', value: line.slice(5).trim() };
                return { type: 'text', value: line };
              });
            setMacros((prev) => [
              { id: `mac_${Date.now()}`, name, actions, createdAt: Date.now() },
              ...prev,
            ]);
            showToast(`Saved macro: ${name}`);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'clips' && (
        <ClipsDialog
          clips={clips}
          onInsert={handleInsertText}
          onAdd={(label, content) =>
            setClips((prev) => [...prev, { id: `clip_${Date.now()}`, label, content }])
          }
          onDelete={(id) => setClips((prev) => prev.filter((c) => c.id !== id))}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'book' && (
        <BookCompilerDialog
          openDocs={documents}
          archive={archive}
          onCompile={(title, html) => {
            const doc = createNewDocument({ title, contentHtml: html, direction: 'rtl', dirty: true });
            setDocuments((prev) => [...prev, doc]);
            setActiveDocId(doc.id);
            showToast(`Compiled book: ${title}`);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'about' && <AboutDialog onClose={() => setActiveDialog(null)} />}

      {closingDoc && (
        <ConfirmCloseDialog
          docTitle={closingDoc.title}
          onCancel={() => setClosingDocId(null)}
          onDiscardAndClose={() => finalizeCloseTab(closingDoc.id)}
          onExportAndClose={async () => {
            if (closingDoc.id !== activeDoc.id) switchTab(closingDoc.id);
            await handleExport('docx', true);
            finalizeCloseTab(closingDoc.id);
          }}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className="ktav-no-print fixed bottom-10 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-md bg-ink text-surface text-[12px] shadow-md pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
