import { measureSeferSourcePages, prepareColumnPrint, prepareSeferIndexPrint } from './utils/printLayout';
import { collectSeferSources, insertSeferNote, NOTE_SECTIONS, printPageStyle, refreshSourceIndex, SOURCE_INDEX } from './services/seferProduction';
import { autosaveDelay } from './utils/autosave';
import { normalizeUiLanguage, translateUi, UiLanguageContext } from './services/uiLanguage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2, RotateCcw, Upload } from 'lucide-react';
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
import { KtavHost, WorkspaceConflict } from './services/hostAdapter';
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
  initHebrewDictionary,
  markSpellErrorsInDom,
  normalizePersonalWord,
  scanHtmlForSpellIssues,
  SPELL_MODE_LABELS,
} from './services/spellService';
import { DEFAULT_FONT_STACK, findFontByCss } from './services/fonts';
import { applyPaintedStyle, capturePaintedStyle, type PaintedStyle } from './services/formatPainter';
import { getEditorSelectionRange, selectedTextSlices, setParagraphStyle, setSelectedTextStyle } from './utils/editorSelection';
import { applyTorahFormatting } from './services/torahFormatting';
import { expandReplacement, type FindMatch } from './services/findReplace';
import FindReplaceWorker from './services/findReplace.worker.ts?worker&inline';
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
import { sameExportRevision,
  clearFindHighlights,
  getRecoveryCandidate,
  isValidDocumentCollection,
  escapeRegExp,
  getCleanEditorHtml,
  normalizeDocumentLayout,
  parseKtavDocument,
  serializeKtavDocument,
} from './utils/editorDom';
import { TopBar } from './components/TopBar';
import { TabBar } from './components/TabBar';
import { StatusBar } from './components/StatusBar';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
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
  LanguageSettingsDialog,
  TableDialog,
  TemplatesDialog,
  UserGuideDialog,
  OtzariaConnectDialog,
} from './components/Dialogs';
import { UpdateDialog } from './components/UpdateDialog';
import { KitveiHakodeshPanel } from './components/KitveiHakodeshPanel';

type ActiveDialog =
  | null
  | 'templates'
  | 'table'
  | 'link'
  | 'settings'
  | 'paragraph'
  | 'macros'
  | 'clips'
  | 'book'
  | 'about'
  | 'guide'
  | 'otzaria'
  | 'updates';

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

export default function App() {
  const initialDoc = useMemo(() => createStarterDocument(), []);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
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
  const [hebrewDictReady, setHebrewDictReady] = useState(false);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const { uiLanguage, uiDirection } = settings;
  const t = (label: string) => translateUi(uiLanguage, label);
  useEffect(() => {
    document.documentElement.lang = uiLanguage;
    document.documentElement.dir = uiDirection;
    document.title = uiLanguage === 'he' ? 'כתב — מעבד תמלילים' : 'Ktav (כתב) — Hebrew-First Word Processor';
  }, [uiLanguage, uiDirection]);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
      : false
  );

  // UI state
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind>(null);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog>(null);
  const [showUpdateGuide, setShowUpdateGuide] = useState(false);
  const [kitveiOpen, setKitveiOpen] = useState(false);
  const [kitveiSearchQuery, setKitveiSearchQuery] = useState('');
  const kitveiInsertTarget = useRef<{ docId: string; range: Range | null } | null>(null);
  const [closingDocId, setClosingDocId] = useState<string | null>(null);
  const [isReadMode, setIsReadMode] = useState(false);
  const [isTrackChanges, setIsTrackChanges] = useState(false);
  const [isSpellMarked, setIsSpellMarked] = useState(false);
  const [spellIssues, setSpellIssues] = useState<SpellIssue[]>([]);
  const [isFormatPainter, setIsFormatPainter] = useState(false);
  const paintedStyleRef = useRef<PaintedStyle | null>(null);
  const paintingRef = useRef(false);

  // Macro recording
  const [isRecordingMacro, setIsRecordingMacro] = useState(false);
  const recordedActionsRef = useRef<MacroAction[]>([]);

  // Save & recovery status
  const [saveStatus, setSaveStatus] = useState<'Saved' | 'Saving…' | 'Unsaved'>('Saved');
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryJournal | null>(null);
  const [toast, setToast] = useState<{ message: string; detail?: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Find & Replace
  const [findOpen, setFindOpen] = useState(false);
  const [findShowReplace, setFindShowReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findReplace, setFindReplace] = useState('');
  const [findCase, setFindCase] = useState(false);
  const [findRegex, setFindRegex] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  const [findMatches, setFindMatches] = useState<number>(0);
  const [findActiveIdx, setFindActiveIdx] = useState<number>(0);
  const findMatchDetails = useRef(new WeakMap<Element, { input: string; match: FindMatch }>());
  const findResumeOffset = useRef<number | null>(null);

  // Selected image for resizing
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);
  const [selectedImgWidthPct, setSelectedImgWidthPct] = useState<number>(100);

  // Custom context menu
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  // Format bar state
  const [format, setFormat] = useState<ActiveFormatState>(DEFAULT_FORMAT);

  // Refs
  const editorRef = useRef<HTMLDivElement>(null);
  const headerRange = useRef<Range | null>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const pdfExportInProgress = useRef(false);

  const [headerHeight, setHeaderHeight] = useState(0);
  useEffect(() => {
    const header = headerRef.current;
    if (!ready || !header) return;
    const observer = new ResizeObserver(() => setHeaderHeight(header.offsetHeight));
    observer.observe(header);
    return () => observer.disconnect();
  }, [ready]);

  const [isHeaderEditing, setIsHeaderEditing] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadedDocIdRef = useRef<string | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const spellTimerRef = useRef<number | null>(null);
  const lastBackupTimeRef = useRef<number>(0);
  const headerHistory = useRef<Map<string, { stack: string[]; idx: number }>>(new Map());
  const [headerActive, setHeaderActive] = useState(false);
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

  const showToast = useCallback((message: string, detail?: string) => {
    setToast({ message, detail });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Background update checks are non-blocking; offline use remains unaffected.
  useEffect(() => {
    const unsubscribe = window.ktavElectron?.onUpdateAvailable(({ latestVersion }) => {
      showToast(`Ktav ${latestVersion} is available. Open Tools → Check for Updates.`);
    });
    return () => unsubscribe?.();
  }, [showToast]);

  // Live workspace snapshot ref for shutdown / IPC handlers
  const workspaceRef = useRef<PersistedWorkspace | null>(null);
  const workspaceWriteQueue = useRef(Promise.resolve());

  const queueWorkspaceWrite = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const next = workspaceWriteQueue.current.then(write);
    workspaceWriteQueue.current = next.then(() => {}, () => {});
    return next;
  }, []);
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
        // Only load data required to open the current workspace before first use.
        // The backup archive can be large and is not needed to start editing.
        const saved = await KtavHost.loadWorkspace();
        if (cancelled) return;

        if (saved !== null) {
          if (
            !saved ||
            typeof saved !== 'object' ||
            !isValidDocumentCollection(saved.documents)
          ) {
            throw new Error(
              'The saved workspace has an invalid document structure. Ktav stopped to protect your existing files.'
            );
          }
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
            setSettings({
              ...DEFAULT_SETTINGS,
              ...saved.settings,
              uiLanguage: normalizeUiLanguage(saved.settings.uiLanguage),
              uiDirection: saved.settings.uiDirection === 'ltr' ? 'ltr' : DEFAULT_SETTINGS.uiDirection,
            });
          }
        }
        // Recovery is helpful but optional: read it after the main workspace is ready
        // so a slow or damaged journal cannot delay opening the editor.
        void KtavHost.readRecovery()
          .then((recovery) => {
            if (!cancelled) setRecoveryBanner(getRecoveryCandidate(saved, recovery));
          })
          .catch((error) => {
            console.warn('Ktav could not read its optional recovery journal:', error);
            if (!cancelled) {
              showToast('The saved workspace opened, but the recovery journal could not be read.');
            }
          });
      } catch (error) {
        // Never silently replace an unreadable existing workspace with a fresh
        // starter document: the first autosave would overwrite the user's data.
        if (!cancelled) {
          setStartupError(
            error instanceof Error
              ? error.message
              : 'Ktav could not read the saved workspace. Your existing files have not been changed.'
          );
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    // Backups are useful in the recovery drawer, but must never delay first paint.
    void KtavHost.loadBackups()
      .then((savedBackups) => {
        if (!cancelled && Array.isArray(savedBackups)) setBackups(savedBackups);
      })
      .catch(() => {
        // Backup history can be loaded later; it is not required to edit.
      });
    void initEnglishDictionary().then((ok) => {
      if (!cancelled && ok) setEnglishDictReady(true);
    });
    // Hspell is a larger supplementary dictionary; load it after first paint so
    // opening a document never waits for its 460k+ generated word forms to parse.
    const hspellTimer = window.setTimeout(() => {
      void initHebrewDictionary().then((ok) => {
        if (!cancelled && ok) setHebrewDictReady(true);
      });
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(hspellTimer);
    };
  }, [showToast]);

  const { direction: printDirection, margins: printMargins, pageSize: printPageSize } = activeDoc;
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const clear = () => {
      cleanup?.();
      cleanup = undefined;
    };
    const prepare = () => {
      if (pdfExportInProgress.current || !editorRef.current) return;
      clear();
      const editor = editorRef.current;
      const style = printPageStyle(document, { direction: printDirection, margins: printMargins, pageSize: printPageSize }, headerRef.current);
      const index = prepareSeferIndexPrint(editor, printDirection);
      const clearColumns = prepareColumnPrint(index?.copy ?? editor);
      cleanup = () => {
        clearColumns?.();
        index?.cleanup();
        style.remove();
      };
    };
    window.addEventListener('beforeprint', prepare);
    window.addEventListener('afterprint', clear);
    return () => {
      window.removeEventListener('beforeprint', prepare);
      window.removeEventListener('afterprint', clear);
      clear();
    };
  }, [printDirection, printMargins, printPageSize]);

  // Push HTML snapshot into custom per-document undo stack
  const pushUndoSnapshot = useCallback((docId: string, html: string, header = false) => {
    const history = header ? headerHistory.current : undoStacksRef.current;
    const entry = history.get(docId) || { stack: [], idx: -1 };
    if (entry.stack[entry.idx] === html) return;
    entry.stack = entry.stack.slice(0, entry.idx + 1);
    entry.stack.push(html);
    if (entry.stack.length > 80) entry.stack.shift();
    entry.idx = entry.stack.length - 1;
    history.set(docId, entry);
    setUndoVersion((v) => v + 1);
  }, []);

  // Load active document HTML into contentEditable when switching tabs or finishing boot
  useEffect(() => {
    if (!ready || !editorRef.current || !activeDoc) return;
    if (loadedDocIdRef.current === activeDoc.id) return;

    editorRef.current.innerHTML = activeDoc.contentHtml || '<p dir="rtl"><br></p>';
    headerRange.current = null;
    setHeaderActive(false);
    if (!headerHistory.current.has(activeDoc.id)) pushUndoSnapshot(activeDoc.id, activeDoc.headerHtml || '', true);
    if (headerRef.current) headerRef.current.innerHTML = activeDoc.headerHtml || '';
    setIsHeaderEditing(false);
    loadedDocIdRef.current = activeDoc.id;
    paintedStyleRef.current = null;
    setIsFormatPainter(false);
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

  const dirtySince = useRef<number | null>(null);
  const editGeneration = useRef(0);
  const pendingSave = useRef(false);
  const booted = useRef(false);
  const [saveConflict, setSaveConflict] = useState(false);

  // Persist workspace reliably + crash recovery journal
  const persistNow = useCallback((): Promise<boolean> => queueWorkspaceWrite(async () => {
    const snapshot = workspaceRef.current;
    if (!snapshot) return false;
    const generation = ++editGeneration.current;
    pendingSave.current = true;
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
    dirtySince.current = null;
    setSaveStatus('Saving…');
    try {
      const savedAt = Date.now();
      await KtavHost.saveWorkspace({ ...snapshot, savedAt });
      // Browser storage commits both records in one transaction.
      if (window.ktavElectron) await KtavHost.writeRecovery({
        cleanShutdown: false,
        timestamp: savedAt,
        activeDocId: snapshot.activeDocId,
        documents: snapshot.documents,
      });
      if (generation === editGeneration.current) {
        pendingSave.current = false;
        setSaveStatus('Saved');
      }

      // Backup history is secondary: a backup failure must not mark a successfully
      // saved workspace as unsaved or block the user's next edit.
      const now = Date.now();
      const curDoc = snapshot.documents.find((d) => d.id === snapshot.activeDocId);
      if (curDoc && now - lastBackupTimeRef.current > 180_000) {
        const snap: BackupSnapshot = {
          id: `bak_${now}`,
          docId: curDoc.id,
          title: curDoc.title,
          contentHtml: curDoc.contentHtml,
          headerHtml: curDoc.headerHtml || '',
          ...normalizeDocumentLayout(curDoc),
          savedAt: now,
          reason: 'autosave',
          wordCount: countDocumentStats(curDoc.contentHtml).words,
        };
        try {
          await KtavHost.saveBackup(snap);
          lastBackupTimeRef.current = now;
          const savedBackups = await KtavHost.loadBackups();
          setBackups(savedBackups);
        } catch {
          // The primary workspace and recovery journal are already safely saved.
        }
      }
      return true;
    } catch (error) {
      if (error instanceof WorkspaceConflict) setSaveConflict(true);
      if (generation === editGeneration.current) setSaveStatus('Unsaved');
      return false;
    }
  }), [queueWorkspaceWrite]);

  const scheduleAutosave = useCallback(() => {
    editGeneration.current++;
    pendingSave.current = true;
    setSaveStatus('Unsaved');
    const now = performance.now();
    dirtySince.current ??= now;
    const remaining = autosaveDelay(settings.autosaveIntervalMs, dirtySince.current, now);
    if (remaining <= 0) {
      void persistNow();
      return;
    }
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistNow();
    }, remaining);
  }, [persistNow, settings.autosaveIntervalMs]);

  useEffect(() => () => {
    if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
  }, []);

  // Start saving while the page is still alive. Warn if it closes before commit.
  useEffect(() => {
    const flush = () => {
      if (workspaceRef.current && ready && !startupError && pendingSave.current) {
        void persistNow();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!ready || startupError || !pendingSave.current) return;
      flush();
      event.preventDefault();
      event.returnValue = true;
    };
    if (!window.ktavElectron) document.addEventListener('visibilitychange', onVisibility);
    if (!window.ktavElectron) window.addEventListener('beforeunload', onUnload);

    let unsubClose: (() => void) | undefined;
    if (window.ktavElectron) {
      unsubClose = window.ktavElectron.onAppBeforeClose(() => queueWorkspaceWrite(async () => {
        if (startupError || !ready) {
          // The saved workspace could not be read, or startup has not finished. Close without writing the
          // placeholder starter document over the user's existing data.
          window.ktavElectron?.confirmCloseReady();
          return;
        }
        try {
          const current = workspaceRef.current;
          if (!current) {
            throw new Error('The workspace is not ready to save.');
          }
          const activeDocId = current.activeDocId;
          if (!current.documents.some((doc) => doc.id === activeDocId)) {
            throw new Error('The active document could not be found in the workspace.');
          }
          const activeHtml = editorRef.current
            ? getCleanEditorHtml(editorRef.current)
            : current.documents.find((doc) => doc.id === activeDocId)?.contentHtml ?? '';
          const documents = current.documents.map((doc) =>
            doc.id === activeDocId
              ? { ...doc, contentHtml: activeHtml, updatedAt: Date.now() }
              : doc
          );
          const workspace = { ...current, documents, savedAt: Date.now() };

          await KtavHost.saveWorkspace(workspace);
          const savedWorkspace = await KtavHost.loadWorkspace();
          const workspaceVerified =
            savedWorkspace &&
            savedWorkspace.activeDocId === workspace.activeDocId &&
            savedWorkspace.documents.length === documents.length &&
            documents.every((doc, index) =>
              JSON.stringify(savedWorkspace.documents[index]) === JSON.stringify(doc)
            );
          if (!workspaceVerified) {
            throw new Error('Ktav could not verify the saved workspace.');
          }

          const recovery = {
            cleanShutdown: true,
            timestamp: workspace.savedAt,
            activeDocId,
            documents,
          };
          await KtavHost.writeRecovery(recovery);
          const savedRecovery = await KtavHost.readRecovery();
          const recoveryVerified =
            savedRecovery &&
            savedRecovery.cleanShutdown &&
            savedRecovery.activeDocId === activeDocId &&
            savedRecovery.documents.length === documents.length &&
            documents.every((doc, index) =>
              JSON.stringify(savedRecovery.documents[index]) === JSON.stringify(doc)
            );
          if (!recoveryVerified) {
            throw new Error('Ktav could not verify the recovery snapshot.');
          }

          if (workspaceRef.current !== current ||
              (editorRef.current && getCleanEditorHtml(editorRef.current) !== activeHtml)) {
            throw new Error('The workspace changed while saving. Try closing again.');
          }
          workspaceRef.current = workspace;
          if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
          setSaveStatus('Saved');
          window.ktavElectron?.confirmCloseReady();
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'Please keep Ktav open and try again.';
          showToast(`Could not verify your saved work: ${detail}`);
        }
      }));
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
      unsubClose?.();
    };
  }, [startupError, ready, persistNow, queueWorkspaceWrite]);

  // Auto-save whenever non-editor metadata changes after boot
  useEffect(() => {
    if (!ready || startupError) return;
    // Merely opening a tab must not invalidate another writer's revision.
    if (!booted.current) {
      booted.current = true;
      return;
    }
    scheduleAutosave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, startupError, documents, archive, stickyNotes, comments, macros, clips, customDictionary, settings]);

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
    },
    [activeDoc, pushUndoSnapshot]
  );

  // Sync toolbar state with live selection
  const refreshFormatState = useCallback(() => {
    const sel = window.getSelection();
    const header = headerRef.current;
    const editor = header && getEditorSelectionRange(header) ? header : editorRef.current;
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
    const range = sel.getRangeAt(0);
    const firstSelectedText = selectedTextSlices(editor, range)[0]?.node.parentElement;
    const sizeStyle = firstSelectedText ? window.getComputedStyle(firstSelectedText) : cs;
    const ptSize = sizeStyle
      ? String(Number((parseFloat(sizeStyle.fontSize) * 0.75).toFixed(2)))
      : String(settings.defaultFontSizePt);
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
  }, [activeDoc.direction, settings.defaultFont, settings.defaultFontSizePt]);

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
        text: (h.textContent || '').trim(),
        index,
      }))
      .filter((h) => h.text.length > 0);
  }, [activeDoc]);

  // Undo / Redo availability
  const { canUndo, canRedo } = useMemo(() => {
    void undoVersion;
    const entry = (headerActive ? headerHistory : undoStacksRef).current.get(activeDoc.id);
    if (!entry) return { canUndo: false, canRedo: false };
    return {
      canUndo: entry.idx > 0,
      canRedo: entry.idx < entry.stack.length - 1,
    };
  }, [activeDoc.id, headerActive, undoVersion]);

  const stepEditorHistory = useCallback((delta: -1 | 1) => {
    if (activeDoc.protected || !editorRef.current) return;
    const entry = (headerActive ? headerHistory : undoStacksRef).current.get(activeDoc.id);
    if (!entry) return;
    const next = entry.idx + delta;
    if (next < 0 || next >= entry.stack.length) return;
    entry.idx = next;
    const html = entry.stack[next];
    const target = headerActive ? headerRef.current : editorRef.current;
    if (!target) return;
    target.innerHTML = html;
    if (headerActive) {
      headerRange.current = null;
      setIsHeaderEditing(true);
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === activeDoc.id ? {
        ...doc, [headerActive ? 'headerHtml' : 'contentHtml']: html, dirty: true, updatedAt: Date.now(),
      } : doc))
    );
    setUndoVersion((version) => version + 1);
  }, [activeDoc.id, activeDoc.protected, headerActive]);

  const handleUndo = useCallback(() => stepEditorHistory(-1), [stepEditorHistory]);
  const handleRedo = useCallback(() => stepEditorHistory(1), [stepEditorHistory]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!ready || !editor) return;
    const onHistory = (event: InputEvent) => {
      if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
      event.preventDefault();
      if (event.inputType === 'historyUndo') handleUndo();
      else handleRedo();
    };
    editor.addEventListener('beforeinput', onHistory);
    const header = headerRef.current;
    header?.addEventListener('beforeinput', onHistory);
    return () => {
      editor.removeEventListener('beforeinput', onHistory);
      header?.removeEventListener('beforeinput', onHistory);
    };
  }, [ready, handleUndo, handleRedo]);

  // Core execCommand helper with macro recording
  const commitHeaderChange = useCallback(() => {
    const headerHtml = headerRef.current?.innerHTML || '';
    pushUndoSnapshot(activeDoc.id, headerHtml, true);
    setDocuments((prev) => prev.map((doc) => doc.id === activeDoc.id && doc.headerHtml !== headerHtml
      ? { ...doc, headerHtml, dirty: true, updatedAt: Date.now() }
      : doc));
  }, [activeDoc.id, pushUndoSnapshot]);

  // Native selects take focus before their change event. Restore the header
  // range only while it still belongs to the current document.
  const focusFormattingTarget = useCallback(() => {
    const header = headerRef.current;
    const saved = headerRange.current;
    if (header && (document.activeElement === header || (saved && header.contains(saved.commonAncestorContainer)))) {
      if (document.activeElement !== header && saved) {
        header.focus();
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(saved);
      }
      return header;
    }
    editorRef.current?.focus();
    return editorRef.current;
  }, []);

  // formatBlock copies inline paragraph sizes onto the new heading, which
  // overrides the heading style. Keep explicit sizes on selected spans.
  const applyingHeading = useRef(false);
  const executeFormat = (editor: HTMLElement, cmd: string, value?: string) => {
    applyingHeading.current = cmd === 'formatBlock' && /^<h[123]>$/i.test(value || '');
    try {
      if (cmd !== 'formatBlock' || !value || !setParagraphStyle(editor, value.replace(/[<>]/g, ''))) {
        document.execCommand(cmd, false, value);
      }
      if (!applyingHeading.current) return;
      const range = getEditorSelectionRange(editor);
      if (!range) return;
      editor.querySelectorAll<HTMLElement>('h1,h2,h3').forEach(heading => {
        if (range.intersectsNode(heading)) heading.style.removeProperty('font-size');
      });
    } finally {
      applyingHeading.current = false;
    }
  };

  const handleExec = useCallback(
    (cmd: string, value?: string) => {
      if (activeDoc.protected && !['copy', 'selectAll'].includes(cmd)) {
        showToast('Document is locked (Read-Only).');
        return;
      }
      const editor = focusFormattingTarget();
      if (!editor) return;
      if (editor === headerRef.current) {
        if (cmd.startsWith('ktav:torah:')) return;
        executeFormat(editor, cmd, value);
        commitHeaderChange();
        refreshFormatState();
        return;
      }
      if (editor && cmd.startsWith('ktav:torah:')) {
        const count = applyTorahFormatting(editor, cmd);
        if (count === 0) {
          showToast('Select one or more paragraphs inside the document first.');
          return;
        }
        if (isRecordingMacro) recordedActionsRef.current.push({ type: 'exec', command: cmd, value });
        commitEditorChange(true);
        refreshFormatState();
        showToast(`Torah formatting applied to ${count} paragraph${count === 1 ? '' : 's'}.`);
        return;
      }
      executeFormat(editor, cmd, value);
      if (isRecordingMacro) {
        if (cmd === 'formatBlock' && value) recordedActionsRef.current.push({ type: 'heading', value: value.replace(/[<>]/g, '') });
        else recordedActionsRef.current.push({ type: 'exec', command: cmd, value });
      }
      commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange, isRecordingMacro, refreshFormatState, showToast]
  );

  const paintSelection = () => {
    const editor = editorRef.current;
    const style = paintedStyleRef.current;
    if (!editor || !style || activeDoc.protected) return;
    const before = getCleanEditorHtml(editor);
    paintingRef.current = true;
    try {
      if (!applyPaintedStyle(editor, style)) return;
    } finally {
      paintingRef.current = false;
    }
    paintedStyleRef.current = null;
    setIsFormatPainter(false);
    pushUndoSnapshot(activeDoc.id, before);
    commitEditorChange(true);
    refreshFormatState();
  };

  const handleSetFont = useCallback(
    (font: string) => {
      if (activeDoc.protected || !editorRef.current) return;
      const editor = focusFormattingTarget();
      if (!editor) return;
      const range = getEditorSelectionRange(editor);
      if (range && !range.collapsed) {
        if (setSelectedTextStyle(editor, range, 'fontFamily', font)) {
          if (editor === headerRef.current) commitHeaderChange();
          else commitEditorChange(true);
        }
      } else if (editor !== headerRef.current) {
        setSettings((s) => ({ ...s, defaultFont: font }));
      }
      setFormat((prev) => ({ ...prev, fontName: font }));
      refreshFormatState();
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange, refreshFormatState]
  );

  const handleSetFontSizePt = useCallback(
    (pt: number) => {
      const editor = focusFormattingTarget();
      if (activeDoc.protected || !editor || !Number.isFinite(pt) || pt <= 0) return;
      const savedRange = getEditorSelectionRange(editor)?.cloneRange();
      editor.focus();
      const selection = editor.ownerDocument.getSelection();
      const focusedRange = getEditorSelectionRange(editor);
      if (savedRange && selection && (!focusedRange || (!savedRange.collapsed && focusedRange.collapsed))) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
      const range = getEditorSelectionRange(editor);
      if (range && !range.collapsed) {
        if (setSelectedTextStyle(editor, range, 'fontSize', `${pt}pt`)) {
          if (editor === headerRef.current) commitHeaderChange();
          else commitEditorChange(true);
        }
      } else if (editor !== headerRef.current) {
        setSettings((s) => ({ ...s, defaultFontSizePt: pt }));
        setFormat((prev) => ({ ...prev, fontSizePt: String(pt) }));
        return;
      }
      refreshFormatState();
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange, refreshFormatState]
  );

  const handleSetBlock = useCallback(
    (tag: string) => handleExec('formatBlock', `<${tag}>`),
    [handleExec]
  );

  const getSelectedBlocks = (editor: HTMLElement | null): HTMLElement[] => {
    const sel = window.getSelection();
    if (!editor || !sel || !sel.rangeCount) return [];
    if (!getEditorSelectionRange(editor)) return [];
    if (editor === headerRef.current && !editor.querySelector('p, h1, h2, h3, h4, li, blockquote, div')) {
      document.execCommand('formatBlock', false, '<p>');
    }
    const range = sel.getRangeAt(0);
    const candidates = Array.from(
      editor.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, div')
    ) as HTMLElement[];
    const matched = candidates.filter((el) => {
      if (el.closest(`${NOTE_SECTIONS}, ${SOURCE_INDEX}, .ktav-toc`)) return false;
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
    (dir: DocDirection, fromMacro = false) => {
      if (activeDoc.protected) return;
      const target = focusFormattingTarget();
      const blocks = getSelectedBlocks(target);
      if (target === headerRef.current && !blocks.length) return;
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
      if (fromMacro) return;
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'direction', value: dir });
      }
      target === headerRef.current ? commitHeaderChange() : commitEditorChange(true);
      refreshFormatState();
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange, isRecordingMacro, refreshFormatState]
  );

  const handleSetLineHeight = useCallback(
    (lh: number) => {
      if (activeDoc.protected) return;
      const target = focusFormattingTarget();
      const blocks = getSelectedBlocks(target);
      if (target === headerRef.current && !blocks.length) return;
      if (blocks.length > 0) {
        blocks.forEach((b) => {
          b.style.lineHeight = String(lh);
        });
        target === headerRef.current ? commitHeaderChange() : commitEditorChange(true);
      } else {
        setSettings((s) => ({ ...s, defaultLineHeight: lh }));
      }
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange]
  );

  const handleIndent = useCallback(
    (delta: 'in' | 'out') => {
      if (activeDoc.protected) return;
      const target = focusFormattingTarget();
      const blocks = getSelectedBlocks(target);
      if (target === headerRef.current && !blocks.length) return;
      blocks.forEach((b) => {
        const cur = parseInt(b.style.marginInlineStart || '0', 10) || 0;
        const next = Math.max(0, Math.min(240, cur + (delta === 'in' ? 28 : -28)));
        b.style.marginInlineStart = next ? `${next}px` : '';
      });
      target === headerRef.current ? commitHeaderChange() : commitEditorChange(true);
    },
    [activeDoc.protected, focusFormattingTarget, commitHeaderChange, commitEditorChange]
  );

  const handleInsertText = useCallback(
    (text: string, sourceReference?: string) => {
      if (activeDoc.protected || !editorRef.current) return false;
      editorRef.current.focus();
      let inserted: boolean;
      if (isTrackChanges || sourceReference) {
        const fragment = document.createElement(isTrackChanges ? 'ins' : 'span');
        if (isTrackChanges) fragment.className = 'ktav-ins';
        const lines = text.split(/\r?\n/);
        for (const [index, line] of lines.entries()) {
          if (index) fragment.append(document.createElement('br'));
          fragment.append(line);
        }
        if (sourceReference) {
          const reference = document.createElement('span');
          reference.dataset.ktavSource = sourceReference;
          reference.textContent = ` (${sourceReference})`;
          fragment.append(reference);
        }
        if (sourceReference) {
          const selection = window.getSelection();
          const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
          if (!range?.collapsed || !editorRef.current.contains(range.startContainer)) return false;
          range.insertNode(fragment);
          range.setStartAfter(fragment);
          range.collapse(true);
          inserted = true;
        } else {
          inserted = document.execCommand('insertHTML', false, fragment.outerHTML);
        }
      } else {
        inserted = document.execCommand('insertText', false, text);
      }
      if (!inserted) return false;
      if (isRecordingMacro) {
        recordedActionsRef.current.push({ type: 'text', value: sourceReference ? `${text} (${sourceReference})` : text });
      }
      commitEditorChange(true);
      return true;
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

  const captureKitveiInsertTarget = useCallback(() => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    kitveiInsertTarget.current = {
      docId: activeDoc.id,
      range: editor && range && editor.contains(range.commonAncestorContainer) ? range.cloneRange() : null,
    };
  }, [activeDoc.id]);

  useEffect(() => {
    if (!kitveiOpen) return;
    const rememberCursor = () => {
      const editor = editorRef.current;
      if (editor && document.activeElement === editor && kitveiInsertTarget.current?.docId === activeDoc.id &&
          getEditorSelectionRange(editor)) {
        captureKitveiInsertTarget();
      }
    };
    document.addEventListener('selectionchange', rememberCursor);
    return () => document.removeEventListener('selectionchange', rememberCursor);
  }, [kitveiOpen, activeDoc.id, captureKitveiInsertTarget]);

  const insertKitveiQuotation = (passage: string, source: string): boolean => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const target = kitveiInsertTarget.current;
    if (!editor || !selection || target?.docId !== activeDoc.id || activeDoc.protected) return false;

    const range = target.range && editor.contains(target.range.endContainer)
      ? target.range.cloneRange()
      : document.createRange();
    if (!editor.contains(range.endContainer)) range.selectNodeContents(editor);
    range.collapse(false);
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    const separator = target.range && !target.range.collapsed ? ' ' : '';
    if (!handleInsertText(separator + passage, source)) return false;
    showToast('Quotation inserted.');
    captureKitveiInsertTarget();
    return true;
  };

  // Receive selected passages from the official Otzaria companion plugin.
  useEffect(() => {
    if (!KtavHost.isElectron()) return;
    return KtavHost.onOtzariaSelection((selection) => {
      if (!selection?.text || activeDoc.protected) {
        if (activeDoc.protected) showToast('This document is protected. Unprotect it before importing.');
        return;
      }
      const source = [selection.bookTitle, selection.reference].filter(Boolean).join(' · ');
      const reference = [selection.bookTitle, selection.reference].filter(Boolean).join(' ');
      const escapeHtml = (value: string) =>
        value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const passageHtml = selection.text
        .split(/\r?\n/)
        .map((line) => escapeHtml(line))
        .join('<br>');
      const citationHtml = source && reference
        ? `<p class="ktav-source-citation"><a href="#" data-ktav-otzaria-ref="${escapeHtml(reference)}" data-ktav-source="${escapeHtml(source)}">מקור: ${escapeHtml(source)}</a></p>`
        : '';
      handleInsertHtml(`<p>${passageHtml}</p>${citationHtml}<p><br></p>`);
      showToast(source ? `Inserted passage from ${source}` : 'Inserted passage from Otzaria');
    });
  }, [activeDoc.protected, handleInsertHtml, showToast]);

  const handleInsertImage = useCallback(() => {
    if (activeDoc.protected) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/gif,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
        showToast('Choose a PNG, JPEG, GIF, or WebP image.');
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        showToast('Images larger than 20 MB cannot be inserted.');
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => showToast('Could not read the selected image.');
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const safeName = file.name.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          handleInsertHtml(
            `<img src="${reader.result}" alt="${safeName}" style="width:65%;" />`
          );
          showToast(`Inserted image: ${file.name}`);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }, [activeDoc.protected, handleInsertHtml, showToast]);

  const handleInsertFootnote = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || activeDoc.protected) return;
    if (insertSeferNote(editor, 'footnote', activeDoc.direction)) commitEditorChange(true);
    else showToast('Place the cursor in the manuscript body before adding a note.');
  }, [activeDoc.direction, activeDoc.protected, commitEditorChange, showToast]);

  const handleInsertEndnote = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || activeDoc.protected) return;
    if (insertSeferNote(editor, 'endnote', activeDoc.direction)) commitEditorChange(true);
    else showToast('Place the cursor in the manuscript body before adding a note.');
  }, [activeDoc.direction, activeDoc.protected, commitEditorChange, showToast]);

  const handleMarkSource = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!editor || activeDoc.protected) return;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      showToast('Select a short source reference within one paragraph.');
      return;
    }
    const text = range.toString().trim();
    const paragraph = (node: Node) => (node instanceof Element ? node : node.parentElement)
      ?.closest('p, div, li, blockquote, h1, h2, h3, h4, td, th');
    const start = paragraph(range.startContainer);
    const end = paragraph(range.endContainer);
    if (!text || !start || start !== end || text.length > 240 || start.closest(SOURCE_INDEX)) {
      showToast('Select a short source reference within one paragraph.');
      return;
    }
    const marker = document.createElement('span');
    if (Array.from(start.querySelectorAll('[data-ktav-source]')).some((source) => range.intersectsNode(source))) return;
    marker.dataset.ktavSource = '';
    marker.append(range.extractContents());
    range.insertNode(marker);
    range.setStartAfter(marker);
    range.collapse(true);
    commitEditorChange(true);
  };

  const handleRefreshSourceIndex = () => {
    const editor = editorRef.current;
    if (!editor || activeDoc.protected) return;
    const sources = collectSeferSources(editor, activeDoc.direction);
    if (!sources.length && !editor.querySelector(SOURCE_INDEX)) {
      showToast('Mark a reference or insert a cited quotation first.');
      return;
    }
    const index = refreshSourceIndex(editor, activeDoc.direction, sources);
    commitEditorChange(true);
    index.scrollIntoView({ block: 'nearest' });
  };

  const handleEditRunningHeader = () => {
    if (activeDoc.protected) return;
    setIsHeaderEditing(true);
    requestAnimationFrame(() => headerRef.current?.focus());
  };

  const captureCurrentManuscript = () => ({
    title: activeDoc.title,
    contentHtml: editorRef.current ? getCleanEditorHtml(editorRef.current) : activeDoc.contentHtml,
    headerHtml: headerRef.current?.innerHTML ?? activeDoc.headerHtml ?? '',
    ...normalizeDocumentLayout(activeDoc),
  });

  const handleCreateBackup = async () => {
    const draft = captureCurrentManuscript();
    const snapshot: BackupSnapshot = {
      ...draft,
      id: `bak_${crypto.randomUUID()}`,
      docId: activeDoc.id,
      savedAt: Date.now(),
      reason: 'manual',
      wordCount: countDocumentStats(draft.contentHtml).words,
    };
    try {
      await KtavHost.saveBackup(snapshot);
      showToast('Backup snapshot created.');
      setBackups(await KtavHost.loadBackups());
    } catch {
      showToast('Could not save or refresh the backup. Please try again.');
    }
  };

  const handleArchiveDocument = () => {
    const draft = captureCurrentManuscript();
    const entry: ArchiveEntry = {
      ...draft,
      direction: activeDoc.direction,
      id: `arc_${crypto.randomUUID()}`,
      tags: [...activeDoc.tags],
      archivedAt: Date.now(),
      wordCount: countDocumentStats(draft.contentHtml).words,
    };
    setArchive((previous) => [entry, ...previous]);
    showToast(`Archived: ${entry.title}`);
  };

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
          const importedFootnoteIds = Array.from(safeHtml.matchAll(/data-fn="(\d+)"/g), (match) => Number(match[1]))
            .filter((id) => Number.isSafeInteger(id) && id > 0);
          const doc = createNewDocument({
            title: baseTitle,
            filePath: res.filePath || null,
            contentHtml: safeHtml,
            headerHtml: sanitizeImportedHtml(imported.headerHtml),
            ...normalizeDocumentLayout(imported),
            footnotesCount: importedFootnoteIds.length ? Math.max(...importedFootnoteIds) : 0,
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast('Opened {detail}', res.fileName);
        } else if (ext === 'ktav' && res.text) {
          const doc = parseKtavDocument(res.text, baseTitle, res.filePath || null);
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast('Opened {detail}', res.fileName);
        } else if ((ext === 'html' || ext === 'htm') && res.text) {
          const parsed = new DOMParser().parseFromString(res.text, 'text/html');
          const exportedHeader = parsed.body.querySelector('.ktav-page-header-export');
          const headerHtml = sanitizeImportedHtml(exportedHeader?.innerHTML || '');
          exportedHeader?.remove();
          const exportedBody = parsed.body.querySelector('.ktav-document-body');
          const columns = exportedBody?.getAttribute('data-ktav-columns') === '2' ? 2 : 1;
          const safeHtml = sanitizeImportedHtml(exportedBody?.innerHTML || parsed.body.innerHTML || res.text);
          const doc = createNewDocument({
            title: baseTitle,
            filePath: res.filePath || null,
            contentHtml: safeHtml,
            headerHtml,
            direction: parsed.documentElement.dir === 'ltr' ? 'ltr' : 'rtl',
            columns,
            dirty: false,
          });
          setDocuments((prev) => [...prev, doc]);
          setActiveDocId(doc.id);
          showToast('Opened {detail}', res.fileName);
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
          showToast('Opened {detail}', res.fileName);
        }
      } catch (err) {
        showToast('Could not open file. {detail}', (err as Error).message);
      }
    },
    [showToast]
  );

  // Listen for Windows file association open events in Electron
  useEffect(() => {
    if (!window.ktavElectron) return;
    return window.ktavElectron.onOpenExternalFile(async (filePath) => {
      try {
        const res = await window.ktavElectron!.readFileByPath(filePath);
        await handleLoadedFile(res);
      } catch (error) {
        showToast('Could not open file. {detail}', error instanceof Error ? error.message : undefined);
      }
    });
  }, [handleLoadedFile, showToast]);

  const handleOpenFile = useCallback(async () => {
    try {
      const res = await KtavHost.openFile();
      await handleLoadedFile(res);
    } catch (error) {
      showToast('Could not open file. {detail}', error instanceof Error ? error.message : undefined);
    }
  }, [handleLoadedFile, showToast]);

  const handleExport = useCallback(
    async (formatKind: 'docx' | 'ktav' | 'html' | 'txt' | 'pdf', forceDialog = false, intent: 'export' | 'save' = 'export') => {
      if (!activeDoc) return;
      const exportCopy = formatKind === 'pdf' || (intent === 'export' && (formatKind === 'html' || formatKind === 'txt'));
      const html = editorRef.current ? getCleanEditorHtml(editorRef.current) : activeDoc.contentHtml;
      try {
        let bytes: Uint8Array;
        if (formatKind === 'pdf') {
          if (pdfExportInProgress.current) return;
          pdfExportInProgress.current = true;
          const printStyle = printPageStyle(document, activeDoc, headerRef.current);
          const editor = editorRef.current;
          const index = editor && prepareSeferIndexPrint(editor, activeDoc.direction);
          const print = () => KtavHost.printToPdf(activeDoc.pageSize);
          try {
            if (index && index.sources.length) {
              index.setPages(await measureSeferSourcePages(index.copy, index.sources, print));
            }
            const staging = index ? index.copy : editor;
            const clearColumns = staging && prepareColumnPrint(staging);
            try {
              bytes = await print();
            } finally {
              clearColumns?.();
            }
          } finally {
            if (index) index.cleanup();
            printStyle.remove();
            pdfExportInProgress.current = false;
          }
        } else if (formatKind === 'docx') {
          bytes = await exportToDocxBytes({
            title: activeDoc.title,
            html,
            headerHtml: activeDoc.headerHtml || '',
            direction: activeDoc.direction,
            pageSize: activeDoc.pageSize,
            margins: activeDoc.margins,
            columns: activeDoc.columns ?? 1,
            pageBorder: activeDoc.pageBorder,
            defaultFont: settings.defaultFont,
            defaultFontSizePt: settings.defaultFontSizePt,
          });
        } else if (formatKind === 'ktav') {
          bytes = serializeKtavDocument(activeDoc, html);
        } else if (formatKind === 'html') {
          bytes = exportToStandaloneHtml(
            activeDoc.title,
            html,
            activeDoc.direction,
            activeDoc.headerHtml || '',
            activeDoc.columns ?? 1,
            settings.defaultFontSizePt,
          );
        } else {
          bytes = exportToPlainText(html);
        }

        const result = await KtavHost.saveFile({
          defaultName: activeDoc.title,
          format: formatKind,
          data: bytes,
          existingPath: exportCopy ? null : activeDoc.filePath,
          forceDialog: exportCopy || forceDialog,
        });

        if (!result.canceled) {
          const fileName = result.fileName || `${activeDoc.title}.${formatKind}`;
          if (exportCopy) {
            showToast('Exported {detail}', fileName);
            return;
          }
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === activeDoc.id
                ? {
                    ...d,
                    dirty: sameExportRevision(d, activeDoc, html) ? false : d.dirty,
                    filePath: d.filePath === activeDoc.filePath ? result.filePath ?? d.filePath : d.filePath,
                  }
                : d
            )
          );
          scheduleAutosave();
          showToast('Saved {detail}', fileName);
        }
      } catch (err) {
        showToast('Could not save the file. {detail}', (err as Error).message);
      }
    },
    [activeDoc, scheduleAutosave, settings.defaultFont, settings.defaultFontSizePt, showToast]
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
          const fresh = createNewDocument({ direction: settings.defaultDirection });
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
      headerHistory.current.delete(id);
      undoStacksRef.current.delete(id);
      setClosingDocId(null);
    },
    [activeDocId, settings.defaultDirection]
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
    if (findOpen) return;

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
    findOpen,
    settings.spellCheckOnType,
    settings.aramaicStrictness,
    customDictSet,
    ignoredDocWordsSet,
    ignoredOnceKeys,
    englishDictReady,
    hebrewDictReady,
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
      setFindError(null);
      setFindMatches(0);
      setFindActiveIdx(0);
      return;
    }

    let re: RegExp;
    try {
      re = new RegExp(findRegex ? findQuery : escapeRegExp(findQuery), findCase ? 'gu' : 'giu');
      setFindError(null);
    } catch {
      setFindError('Invalid regular expression. Check the pattern and try again.');
      setFindMatches(0);
      setFindActiveIdx(0);
      return;
    }
    // Spell marks can split a text run and invalidate worker node snapshots.
    clearSpellMarks(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    const offsets: number[] = [];
    let offset = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (node.data.trim()) {
        nodes.push(node);
        offsets.push(offset);
      }
      offset += node.length;
    }
    const resumeOffset = findResumeOffset.current;
    findResumeOffset.current = null;

    setFindMatches(0);
    setFindActiveIdx(0);
    if (!nodes.length) return;

    const texts = nodes.map((node) => node.data);
    let worker: Worker;
    try {
      worker = new FindReplaceWorker();
    } catch {
      setFindError('Search could not start.');
      return;
    }
    const timeout = window.setTimeout(() => {
      worker.terminate();
      setFindError('Search took too long. Try a narrower expression.');
    }, 1500);
    const stop = () => {
      window.clearTimeout(timeout);
      worker.terminate();
    };
    worker.onerror = () => {
      stop();
      setFindError('Search could not finish.');
    };
    worker.onmessage = (event: MessageEvent<FindMatch[][] | null>) => {
      stop();
      if (!event.data) {
        setFindError('More than 10,000 matches. Narrow the search before replacing.');
        return;
      }
      let count = 0;
      let first: HTMLElement | undefined;
      let active: { mark: HTMLElement; index: number } | undefined;
      for (const [index, matches] of event.data.entries()) {
        const node = nodes[index];
        const input = texts[index];
        if (!matches.length || !el.contains(node) || node.data !== input) continue;
        const fragment = document.createDocumentFragment();
        let cursor = 0;
        for (const match of matches) {
          if (match.index > cursor) fragment.append(input.slice(cursor, match.index));
          const mark = document.createElement('mark');
          mark.className = 'ktav-find-hl';
          mark.textContent = match.text;
          findMatchDetails.current.set(mark, { input, match });
          first ??= mark;
          if (!active && resumeOffset !== null && offsets[index] + match.index >= resumeOffset) {
            active = { mark, index: count };
          }
          count++;
          fragment.append(mark);
          cursor = match.index + match.text.length;
        }
        if (cursor < input.length) fragment.append(input.slice(cursor));
        node.replaceWith(fragment);
      }
      const activeMark = active?.mark ?? first;
      activeMark?.classList.add('ktav-find-hl-active');
      if (resumeOffset !== null && activeMark) activeMark.scrollIntoView({ block: 'nearest' });
      setFindActiveIdx(active?.index ?? 0);
      setFindMatches(count);
    };
    worker.postMessage({ texts, source: re.source, flags: re.flags });
    return stop;
  }, [findOpen, findQuery, findCase, findRegex, activeDoc.id, activeDoc.contentHtml]);

  const replaceFindMatch = (mark: Element, resumeIn?: HTMLElement): boolean => {
    const details = findMatchDetails.current.get(mark);
    if (!details || mark.textContent !== details.match.text) return false;
    const replacement = findRegex
      ? expandReplacement(findReplace, details.input, details.match)
      : findReplace;
    if (replacement === details.match.text) return false;
    if (resumeIn) {
      const before = document.createRange();
      before.selectNodeContents(resumeIn);
      before.setEndBefore(mark);
      findResumeOffset.current = before.toString().length + replacement.length;
    }
    mark.replaceWith(document.createTextNode(replacement));
    return true;
  };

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
      const editor = editorRef.current;
      if (!editor || activeDoc.protected) return;
      editor.focus();
      for (const act of macro.actions) {
        if (act.type === 'exec' && act.command) {
          if (act.command.startsWith('ktav:torah:')) applyTorahFormatting(editor, act.command);
          else document.execCommand(act.command, false, act.value);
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
          handleSetParagraphDir(act.value, true);
        }
      }
      commitEditorChange(true);
      refreshFormatState();
      showToast(`Ran macro: ${macro.name}`);
    },
    [activeDoc.direction, activeDoc.protected, commitEditorChange, handleSetParagraphDir, refreshFormatState, showToast]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (closingDocId) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'F1' && !mod && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (activeDialog === 'updates') setShowUpdateGuide(true);
        else if (!activeDialog) setActiveDialog('guide');
        return;
      }
      if (activeDialog === 'guide' || showUpdateGuide) return;
      if (e.key === 'Escape' && isFormatPainter && !activeDialog) {
        e.preventDefault();
        setIsFormatPainter(false);
        paintedStyleRef.current = null;
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        setIsReadMode((r) => !r);
        return;
      }
      if (!mod) return;
      const key = e.key.toLowerCase();
      const k = !/^[a-z]$/.test(key) && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : key;
      if (k === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          void handleExport('docx', true);
        } else {
          const extension = activeDoc.filePath?.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
          const format =
            extension === 'ktav'
              ? 'ktav'
              : extension === 'html' || extension === 'htm'
                ? 'html'
                : extension === 'txt'
                  ? 'txt'
                  : 'docx';
          void handleExport(format, !activeDoc.filePath, 'save');
        }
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
      } else if (k === 'z' || k === 'y' || e.code === 'KeyZ' || e.code === 'KeyY') {
        const target = e.target instanceof HTMLElement ? e.target : null;
        const editable = target?.closest('[contenteditable]');
        // Other text fields own their native editing history.
        if (target?.closest('input, textarea') || (editable && editable !== editorRef.current && editable !== headerRef.current)) return;
        e.preventDefault();
        if (k === 'y' || e.code === 'KeyY' || e.shiftKey) handleRedo();
        else handleUndo();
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
    closingDocId,
    handleExport,
    handleInsertFootnote,
    handleOpenFile,
    handleRedo,
    handleSetParagraphDir,
    handleUndo,
    activeDoc.filePath,
    settings.defaultDirection,
    showToast,
    activeDialog,
    isFormatPainter,
    showUpdateGuide,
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

  const headerTop = Math.round(marginPadPx / 2);
  const bodyTop = activeDoc.headerHtml ? Math.max(marginPadPx, headerTop + headerHeight + 10) : marginPadPx;
  const closingDoc = closingDocId ? documents.find((d) => d.id === closingDocId) : null;
  const closingFormat = closingDoc?.filePath?.toLowerCase().endsWith('.docx') ? 'docx' : 'ktav';
  const closingPath = closingDoc?.filePath?.toLowerCase().endsWith('.' + closingFormat) ? closingDoc.filePath : null;

  if (startupError) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-desk text-ink p-8">
        <div className="w-full max-w-xl rounded-xl border border-line bg-surface p-7 shadow-sm">
          <h1 className="text-xl font-semibold mb-3">Ktav couldn’t open your saved workspace</h1>
          <p className="text-sm leading-6 mb-3">
            Ktav stopped before opening an empty document because it could not safely read your existing workspace.
            Your saved workspace and recovery files have not been overwritten.
          </p>
          <pre className="text-xs whitespace-pre-wrap break-words rounded bg-desk p-3 mb-5">{startupError}</pre>
          <button
            type="button"
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const [toastPrefix, toastSuffix] = toast ? t(toast.message).split('{detail}') : [];

  return (
    <UiLanguageContext.Provider value={uiLanguage}>
      <style>{`@media print {
        @page { size: ${activeDoc.pageSize === 'Letter' ? 'Letter' : 'A4'}; margin: ${activeDoc.headerHtml ? headerTop : marginPadPx}px ${marginPadPx}px ${marginPadPx}px; }
        .ktav-page-header.has-content { height: ${bodyTop - headerTop}px; }
      }`}</style>
    <div
      className={`ktav-workspace h-full w-full flex flex-col bg-desk text-ink ${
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
        if (file.size > 100 * 1024 * 1024) {
          showToast('The dropped file exceeds Ktav’s 100 MB import limit.');
          return;
        }
        if (file.type.startsWith('image/')) {
          if (activeDoc.protected) {
            showToast('This document is protected. Unprotect it before inserting an image.');
            return;
          }
          if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
            showToast('Only PNG, JPEG, GIF, and WebP images can be inserted.');
            return;
          }
          if (file.size > 20 * 1024 * 1024) {
            showToast('Images larger than 20 MB cannot be inserted.');
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => showToast('Could not read the dropped image.');
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              const safeName = file.name.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
              handleInsertHtml(
                `<img src="${reader.result}" alt="${safeName}" style="width:65%;" />`
              );
              showToast(`Inserted image: ${file.name}`);
            }
          };
          reader.readAsDataURL(file);
        } else {
          try {
            const res = await KtavHost.readDroppedFile(file);
            await handleLoadedFile(res);
          } catch (error) {
            showToast('Could not open dropped file. {detail}', error instanceof Error ? error.message : undefined);
          }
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
        onSetColumns={(columns) => {
          setDocuments((prev) =>
            prev.map((d) => (d.id === activeDoc.id ? { ...d, columns, dirty: true, updatedAt: Date.now() } : d))
          );
          showToast(columns === 2 ? 'Two-column layout enabled.' : 'One-column layout enabled.');
        }}
        onSetLineHeight={handleSetLineHeight}
        onIndent={handleIndent}
        onClearFormat={() => handleExec('removeFormat')}
        onToggleFormatPainter={() => {
          if (isFormatPainter) {
            setIsFormatPainter(false);
            paintedStyleRef.current = null;
          } else {
            const style = editorRef.current && capturePaintedStyle(editorRef.current);
            if (!style || activeDoc.protected) {
              showToast('Place the cursor in the text whose formatting you want to copy.');
              return;
            }
            paintedStyleRef.current = style;
            setIsFormatPainter(true);
            showToast('Format Painter active — select text to apply.');
          }
        }}
        onInsertText={handleInsertText}
        onInsertImage={handleInsertImage}
        onInsertFootnote={handleInsertFootnote}
        onInsertEndnote={handleInsertEndnote}
        onMarkSource={handleMarkSource}
        onRefreshSourceIndex={handleRefreshSourceIndex}
        onEditRunningHeader={handleEditRunningHeader}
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
        onOpenFile={() => void handleOpenFile()}
        onSaveWorkspace={() =>
          void persistNow().then((saved) =>
            showToast(saved ? 'Workspace saved locally.' : 'Could not save the workspace. Please try again.')
          )
        }
        onExport={(fmt, force) => void handleExport(fmt, force)}
        onCreateBackup={handleCreateBackup}
        onSaveToArchive={handleArchiveDocument}
        onPrint={() => void KtavHost.printDocument()}
        onOpenFind={(withReplace) => {
          setFindOpen(true);
          setFindShowReplace(Boolean(withReplace));
        }}
        kitveiOpen={kitveiOpen && !isReadMode}
        onOpenDialog={(kind) => {
          if (kind === 'kitvei') {
            if (!kitveiOpen) {
              captureKitveiInsertTarget();
              setKitveiSearchQuery('');
              setActiveDrawer(null);
            }
            setKitveiOpen(!kitveiOpen);
            return;
          }
          setActiveDialog(kind);
        }}
        onToggleDrawer={(drawer) => {
          setKitveiOpen(false);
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
        onAddComment={() => {
            setKitveiOpen(false);
            setActiveDrawer('comments');
          }}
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
        <TabBar
          documents={documents}
          activeDocId={activeDoc.id}
          onSelectTab={switchTab}
          onRenameTab={(id, cleanTitle) => {
            setDocuments((prev) =>
              prev.map((x) => (x.id === id ? { ...x, title: cleanTitle, dirty: true } : x))
            );
          }}
          onCloseTab={requestCloseTab}
          onNewTab={() => {
            const doc = createNewDocument({ direction: settings.defaultDirection });
            setDocuments((prev) => [...prev, doc]);
            setActiveDocId(doc.id);
          }}
        />
      )}

      {/* Crash Recovery Banner */}
      {saveConflict && (
        <div role="alert" className="ktav-no-print bg-amber-100 text-amber-950 px-4 py-2">
          Another tab saved this workspace. Your changes here are unsaved. Export your edited documents before reloading.
        </div>
      )}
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
                headerHistory.current.clear();
                undoStacksRef.current.clear();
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
              <span>{t("Restore")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryBanner(null);
                void KtavHost.clearRecovery().catch(() => showToast('Could not dismiss the stored recovery copy.'));
              }}
              className="px-2.5 h-7 rounded border border-line text-muted hover:text-ink"
            >
              {t("Dismiss")}
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className={`ktav-workspace-main flex-1 flex min-h-0 overflow-hidden relative ${kitveiOpen && !isReadMode ? 'ktav-research-layout max-[680px]:flex-col' : ''}`}>
        {activeDrawer && !isReadMode && !kitveiOpen && (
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
            onSaveToArchive={handleArchiveDocument}
            onRestoreArchive={(entry) => {
              const doc = createNewDocument({
                title: entry.title,
                contentHtml: entry.contentHtml,
                headerHtml: entry.headerHtml || '',
                ...normalizeDocumentLayout(entry),
                tags: [...entry.tags],
                dirty: false,
              });
              setDocuments((prev) => [...prev, doc]);
              setActiveDocId(doc.id);
              showToast(`Opened archived copy: ${entry.title}`);
            }}
            onDeleteArchive={(id) => setArchive((prev) => prev.filter((a) => a.id !== id))}
            onCreateBackup={handleCreateBackup}
            onRestoreBackup={(snap) => {
              const doc = createNewDocument({
                title: `${snap.title} (Restored)`,
                contentHtml: snap.contentHtml,
                headerHtml: snap.headerHtml || '',
                ...normalizeDocumentLayout(snap),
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
          className="ktav-print-area flex-1 overflow-auto py-8 px-6 flex flex-col ktav-canvas-align relative"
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
              title={t("Exit Focus Mode (F11)")}
              className="ktav-no-print fixed top-3 end-4 z-30 h-7 px-2.5 inline-flex items-center gap-1.5 rounded bg-surface/90 border border-line shadow-xs text-[11.5px] text-muted hover:text-ink hover:bg-surface transition-colors whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>{t("Exit Focus")}</span>
            </button>
          )}

          {/* Floating image resize bar when an inline image is selected */}
          {selectedImg && !activeDoc.protected && (
            <div className="ktav-no-print sticky top-2 z-20 mb-3 px-3 py-1.5 bg-surface border border-line rounded-md shadow-md flex items-center gap-3 text-[12px]">
              <span className="text-muted">{t("Image width")}</span>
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
              <span className="tabular-nums w-9 text-end">{selectedImgWidthPct}%</span>
              <button
                type="button"
                onClick={() => {
                  selectedImg.style.display = 'block';
                  selectedImg.style.margin = '0.75em auto';
                  commitEditorChange(true);
                }}
                className="text-muted hover:text-ink"
              >
                {t("Center")}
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
                {t("Remove")}
              </button>
            </div>
          )}

          {/* Paper Canvas */}
          <div
            style={{
              width: `${Math.round((pageWidthPx * settings.zoom) / 100)}px`,
              minHeight: `${Math.round((1123 * settings.zoom) / 100)}px`,
            }}
            dir="ltr"
            className="ktav-paper-canvas shrink-0 relative"
          >
            <div
              ref={headerRef}
              contentEditable={!activeDoc.protected}
              suppressContentEditableWarning
              spellCheck={false}
              dir={activeDoc.direction}
              lang={activeDoc.direction === 'rtl' ? 'he' : 'en'}
              aria-label={t("Page header")}
              data-placeholder={t("Double-click to edit page header")}
              className={`ktav-page-header ${isHeaderEditing ? 'is-editing' : ''} ${activeDoc.headerHtml ? 'has-content' : ''}`}
              style={{
                top: `${headerTop * settings.zoom / 100}px`,
                left: `${(marginPadPx + 1) * settings.zoom / 100}px`,
                width: `${pageWidthPx - 2 * (marginPadPx + 1)}px`,
                transform: `scale(${settings.zoom / 100})`,
                transformOrigin: 'top left',
                fontFamily: settings.defaultFont,
                fontSize: '10pt',
                display: isHeaderEditing || Boolean(activeDoc.headerHtml) ? 'block' : 'none',
              }}
              onDoubleClick={() => setIsHeaderEditing(true)}
              onFocus={() => { setHeaderActive(true); setIsHeaderEditing(true); }}
              onBlur={() => {
                const header = headerRef.current;
                headerRange.current = header ? getEditorSelectionRange(header)?.cloneRange() ?? null : null;
                setIsHeaderEditing(false);
              }}
              onInput={() => { if (!applyingHeading.current) commitHeaderChange(); }}
            />
            <div
              ref={editorRef}
              onFocus={() => { headerRange.current = null; setHeaderActive(false); }}
              contentEditable={!activeDoc.protected}
              suppressContentEditableWarning
              spellCheck={false}
              dir={activeDoc.direction}
              lang={activeDoc.direction === 'rtl' ? 'he' : 'en'}
              aria-label={t("Document writing canvas")}
              className={`ktav-editor border border-line rounded-[2px] ${
                activeDoc.pageBorder ? 'ktav-page-border' : ''
              }`}
              style={{
                width: `${pageWidthPx}px`,
                minHeight: '1123px',
                padding: `${bodyTop}px ${marginPadPx}px ${marginPadPx}px`,
                fontFamily: settings.defaultFont,
                fontSize: `${settings.defaultFontSizePt}pt`,
                lineHeight: settings.defaultLineHeight,
                columnCount: activeDoc.columns === 2 ? 2 : undefined,
                columnGap: '28px',
                columnFill: 'balance',
                transform: settings.zoom === 100 ? undefined : `scale(${settings.zoom / 100})`,
                transformOrigin: 'top left',
              }}
              onInput={() => {
                if (!paintingRef.current && !applyingHeading.current) commitEditorChange(true);
              }}
              onDoubleClick={(e) => {
                if (activeDoc.protected) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const unscaledY = (e.clientY - rect.top) / (settings.zoom / 100);
                if (unscaledY <= marginPadPx) {
                  e.preventDefault();
                  setIsHeaderEditing(true);
                  requestAnimationFrame(() => {
                    const header = headerRef.current;
                    if (!header) return;
                    header.focus();
                    const range = document.createRange();
                    range.selectNodeContents(header);
                    range.collapse(false);
                    const selection = window.getSelection();
                    selection?.removeAllRanges();
                    selection?.addRange(range);
                  });
                }
              }}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                // Handle cross-document links
                const anchor = target.closest('a') as HTMLAnchorElement | null;
                if (anchor?.dataset.ktavOtzariaRef) {
                  e.preventDefault();
                  void KtavHost.openOtzariaReference(anchor.dataset.ktavOtzariaRef).then((opened) => {
                    if (!opened) showToast('Otzaria could not be opened. Check that it is installed.');
                  });
                  return;
                }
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
              }}
              onMouseUp={() => {
                if (isFormatPainter) paintSelection();
              }}
              onKeyUp={(e) => {
                if (isFormatPainter && e.shiftKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
                  paintSelection();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && isFormatPainter) {
                  paintedStyleRef.current = null;
                  setIsFormatPainter(false);
                }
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
                  selectedText: (window.getSelection()?.toString() || '').trim().slice(0, 500),
                });
              }}
            />
          </div>
        </main>

        <KitveiHakodeshPanel
            open={kitveiOpen && !isReadMode}
            onClose={() => {
              setKitveiOpen(false);
              editorRef.current?.focus();
            }}
            searchQuery={kitveiSearchQuery}
            uiLanguage={uiLanguage}
            uiDirection={uiDirection}
            onInsertQuotation={insertKitveiQuotation}
          />

        {/* Drag & Drop File Overlay */}
        {isDragOver && (
          <div className="ktav-no-print absolute inset-0 z-40 bg-accent/10 border-2 border-dashed border-accent flex items-center justify-center pointer-events-none">
            <div className="bg-surface border border-line rounded-md px-5 py-3 shadow-lg flex items-center gap-2.5 text-sm font-medium text-ink">
              <Upload className="w-4 h-4 text-accent" />
              <span>{t("Drop a document or image to open it")}</span>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Bottom Status Bar */}
      <StatusBar
        saveStatus={saveStatus}
        pages={stats.pages}
        words={stats.words}
        chars={stats.chars}
        isTrackChanges={isTrackChanges}
        spellMode={activeSpellMode}
        spellIssueCount={spellIssues.length}
        paragraphDirection={format.direction}
        pageSize={activeDoc.pageSize}
        zoom={settings.zoom}
        onToggleSpellDrawer={() => {
          setKitveiOpen(false);
          setActiveDrawer((prev) => {
            const next = prev === 'spellcheck' ? null : 'spellcheck';
            if (next === 'spellcheck') setTimeout(() => runSpellCheck(false, true), 30);
            return next;
          });
        }}
        onToggleParagraphDir={() =>
          handleSetParagraphDir(format.direction === 'rtl' ? 'ltr' : 'rtl')
        }
        onZoomChange={(nextZoom) => setSettings((s) => ({ ...s, zoom: nextZoom }))}
      />

      {/* Custom Right-Click Context Menu */}
      {ctxMenu && (
        <ContextMenu
          menu={ctxMenu}
          onClose={() => setCtxMenu(null)}
          onReplaceSuggestion={(occKey, original, suggestion) => {
            if (occKey) {
              replaceSingleSpellMark(occKey, original, suggestion);
            } else {
              replaceSpellWord(original, suggestion);
            }
          }}
          onAddCustomWord={handleAddCustomWord}
          onIgnoreOnce={handleIgnoreSpellOnce}
          onIgnoreInDoc={handleIgnoreSpellWordInDoc}
          onExec={handleExec}
          onPastePlainText={async () => {
            try {
              const t = await navigator.clipboard.readText();
              if (t) handleInsertText(t);
            } catch {
              showToast('Press Ctrl+Shift+V to paste plain text.');
            }
          }}
          onSetParagraphDir={handleSetParagraphDir}
          onAddComment={() => {
            setKitveiOpen(false);
            setActiveDrawer('comments');
          }}
          onTableAction={handleTableAction}
          onSearchKitvei={(query) => {
            captureKitveiInsertTarget();
            setKitveiSearchQuery(query.trim());
            setActiveDrawer(null);
            setKitveiOpen(true);
          }}
        />
      )}

      {/* Floating Find & Replace */}
      {findOpen && (
        <FindReplaceBar
          showReplace={findShowReplace}
          query={findQuery}
          replacement={findReplace}
          caseSensitive={findCase}
          regexMode={findRegex}
          error={findError}
          matchCount={findMatches}
          activeMatch={findActiveIdx}
          onQueryChange={setFindQuery}
          onReplacementChange={setFindReplace}
          onToggleCase={() => setFindCase((c) => !c)}
          onToggleRegex={() => setFindRegex((r) => !r)}
          onToggleReplace={() => setFindShowReplace((r) => !r)}
          onPrev={() => jumpToFindMatch(findActiveIdx - 1)}
          onNext={() => jumpToFindMatch(findActiveIdx + 1)}
          onReplaceOne={() => {
            const el = editorRef.current;
            if (!el || activeDoc.protected) return;
            const active = el.querySelector('mark.ktav-find-hl-active');
            if (!active) return;
            if (!replaceFindMatch(active, el)) return;
            commitEditorChange(true);
          }}
          onReplaceAll={() => {
            const el = editorRef.current;
            if (!el || activeDoc.protected) return;
            const marks = Array.from(el.querySelectorAll('mark.ktav-find-hl'));
            const replaced = marks.filter((mark) => replaceFindMatch(mark)).length;
            if (!replaced) return;
            el.normalize();
            commitEditorChange(true);
            setFindMatches(0);
            showToast(`Replaced ${replaced} occurrences.`);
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

      {activeDialog === 'settings' && (
        <LanguageSettingsDialog
          language={uiLanguage}
          direction={uiDirection}
          onDirectionChange={(direction) => setSettings((current) => ({ ...current, uiDirection: direction }))}
          onChange={(language) => setSettings((current) => ({ ...current, uiLanguage: language }))}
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
            const header = document.createElement('p');
            header.dir = 'auto';
            header.textContent = title;
            const doc = createNewDocument({ title, contentHtml: html, headerHtml: header.outerHTML, direction: 'rtl', dirty: true });
            setDocuments((prev) => [...prev, doc]);
            setActiveDocId(doc.id);
            showToast(`Compiled book: ${title}`);
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {activeDialog === 'guide' && <UserGuideDialog onClose={() => setActiveDialog(null)} />}

      {activeDialog === 'about' && <AboutDialog onClose={() => setActiveDialog(null)} />}

      {activeDialog === 'otzaria' && <OtzariaConnectDialog onClose={() => setActiveDialog(null)} />}

      {activeDialog === 'updates' && (
        <UpdateDialog
          onClose={() => setActiveDialog(null)}
          onOpenGuide={() => setShowUpdateGuide(true)}
          isGuideOpen={showUpdateGuide}
          onBeforeInstall={async () => queueWorkspaceWrite(async () => {
            const current = workspaceRef.current;
            if (!current) throw new Error('The workspace is not ready to save. Please try again.');
            const currentHtml = editorRef.current
              ? getCleanEditorHtml(editorRef.current)
              : activeDoc.contentHtml;
            const documents = current.documents.map((doc) =>
              doc.id === activeDoc.id
                ? { ...doc, contentHtml: currentHtml, updatedAt: Date.now() }
                : doc
            );
            const workspace = { ...current, documents, savedAt: Date.now() };
            await KtavHost.saveWorkspace(workspace);
            const savedWorkspace = await KtavHost.loadWorkspace();
            const workspaceVerified =
              savedWorkspace &&
              savedWorkspace.documents.length === documents.length &&
              documents.every((doc, index) =>
                savedWorkspace.documents[index]?.id === doc.id &&
                savedWorkspace.documents[index]?.contentHtml === doc.contentHtml
              );
            if (!workspaceVerified) {
              throw new Error('Ktav could not verify the saved workspace. The update was not started.');
            }
            const recovery = {
              cleanShutdown: true,
              timestamp: workspace.savedAt,
              activeDocId: workspace.activeDocId,
              documents,
            };
            await KtavHost.writeRecovery(recovery);
            const savedRecovery = await KtavHost.readRecovery();
            if (
              !savedRecovery ||
              !savedRecovery.cleanShutdown ||
              savedRecovery.documents.length !== documents.length ||
              !documents.every((doc, index) =>
                savedRecovery.documents[index]?.id === doc.id &&
                savedRecovery.documents[index]?.contentHtml === doc.contentHtml
              )
            ) {
              throw new Error('Ktav could not verify the recovery snapshot. The update was not started.');
            }
            workspaceRef.current = workspace;
            setSaveStatus('Saved');
          })}
        />
      )}

      {activeDialog === 'updates' && showUpdateGuide && (
        <UserGuideDialog initialSection="files" onClose={() => setShowUpdateGuide(false)} />
      )}

      {closingDoc && (
        <ConfirmCloseDialog
          docTitle={closingDoc.title}
          format={closingFormat}
          needsSaveLocation={!closingPath}
          onCancel={() => setClosingDocId(null)}
          onDiscardAndClose={() => finalizeCloseTab(closingDoc.id)}
          onSaveAndClose={async () => {
            const target = closingDoc;
            const html =
              target.id === activeDoc.id && editorRef.current
                ? getCleanEditorHtml(editorRef.current)
                : target.contentHtml;
            try {
              const bytes = closingFormat === 'ktav'
                ? serializeKtavDocument(target, html)
                : await exportToDocxBytes({
                    title: target.title,
                    html,
                    headerHtml: target.headerHtml || '',
                    direction: target.direction,
                    pageSize: target.pageSize,
                    margins: target.margins,
                    columns: target.columns ?? 1,
                    pageBorder: target.pageBorder,
                    defaultFont: settings.defaultFont,
                    defaultFontSizePt: settings.defaultFontSizePt,
                  });
              const result = await KtavHost.saveFile({
                defaultName: target.title,
                format: closingFormat,
                data: bytes,
                existingPath: closingPath,
              });
              // A cancelled dialog is not a save. Keep the tab and its edits open.
              if (result.canceled) return;
              const current = workspaceRef.current?.documents.find((doc) => doc.id === target.id);
              if (!current) return;
              if (!sameExportRevision(current, target, html)) {
                showToast('Saved a copy. The tab stayed open because it has newer changes.');
                setClosingDocId(null);
                return;
              }
              finalizeCloseTab(target.id);
              showToast('Saved {detail}', result.fileName || `${target.title}.${closingFormat}`);
            } catch (err) {
              showToast('Could not save the file. {detail}', (err as Error).message);
            }
          }}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className="ktav-no-print fixed bottom-10 left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100%-2rem)] px-3.5 py-1.5 rounded-md bg-ink text-surface text-[12px] wrap-anywhere shadow-md pointer-events-none"
        >
          {toastPrefix}{toast.detail && <bdi>{toast.detail}</bdi>}{toastSuffix}
        </div>
      )}
    </div>
    </UiLanguageContext.Provider>
  );
}
