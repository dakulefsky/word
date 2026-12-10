export type UiLanguage = 'he' | 'en';

export type DocDirection = 'rtl' | 'ltr';
export type PageSize = 'A4' | 'Letter';
export type MarginPreset = 'normal' | 'narrow' | 'wide';
export type ThemeMode = 'light' | 'dark' | 'system';

export type SpellMode = 'auto' | 'he' | 'arc' | 'en' | 'off';
export type SpellLanguage = 'he' | 'arc' | 'en';
export type AramaicStrictness = 'conservative' | 'balanced';

export type FontCategory =
  | 'hebrew-traditional'
  | 'hebrew-modern'
  | 'english-serif'
  | 'english-sans';

export interface FontDefinition {
  id: string;
  label: string;
  hebrewLabel?: string;
  category: FontCategory;
  cssStack: string;
  wordAsciiFont: string;
  wordCsFont: string;
  bundled: boolean;
  license: string;
  sample: string;
  sampleDir: 'rtl' | 'ltr';
}

export type DrawerKind =
  | null
  | 'outline'
  | 'notes'
  | 'comments'
  | 'spellcheck'
  | 'archive'
  | 'backups'
  | 'search';

export interface KtavDocument {
  id: string;
  title: string;
  filePath: string | null;
  contentHtml: string;
  /** Optional repeating page header HTML, edited separately from the body. */
  headerHtml?: string;
  direction: DocDirection;
  pageSize: PageSize;
  margins: MarginPreset;
  /** Number of text columns in the document body. */
  columns?: 1 | 2;
  pageBorder: boolean;
  footnotesCount: number;
  endnotesCount: number;
  tags: string[];
  spellMode?: SpellMode;
  ignoredWords?: string[];
  scrollTop: number;
  dirty: boolean;
  protected: boolean;
  createdAt: number;
  updatedAt: number;
}

export type DocumentLayout = Pick<KtavDocument, 'direction' | 'pageSize' | 'margins' | 'columns' | 'pageBorder'>;

export interface BackupSnapshot extends Partial<DocumentLayout> {
  id: string;
  docId: string;
  title: string;
  contentHtml: string;
  headerHtml?: string;
  savedAt: number;
  reason: 'autosave' | 'manual' | 'crash-recovery';
  wordCount: number;
}

export interface ArchiveEntry extends Partial<DocumentLayout> {
  id: string;
  title: string;
  contentHtml: string;
  headerHtml?: string;
  direction: DocDirection;
  tags: string[];
  archivedAt: number;
  wordCount: number;
}

export interface StickyNote {
  id: string;
  title: string;
  body: string;
  color: 'neutral' | 'amber' | 'blue' | 'sage';
  pinned: boolean;
  updatedAt: number;
}

export interface DocComment {
  id: string;
  docId: string;
  anchorText: string;
  author: string;
  text: string;
  createdAt: number;
  resolved: boolean;
}

export interface MacroAction {
  type:
    | 'exec'
    | 'text'
    | 'heading'
    | 'separator'
    | 'page_break'
    | 'date'
    | 'hebrew_date'
    | 'direction';
  command?: string;
  value?: string;
}

export interface KtavMacro {
  id: string;
  name: string;
  shortcut?: string;
  actions: MacroAction[];
  createdAt: number;
}

export interface QuickClip {
  id: string;
  label: string;
  content: string;
}

export interface WorkspaceSettings {
  uiLanguage: UiLanguage;
  uiDirection: DocDirection;
  theme: ThemeMode;
  darkPaper: boolean;
  zoom: number;
  defaultFont: string;
  defaultFontSizePt: number;
  defaultLineHeight: number;
  defaultDirection: DocDirection;
  autosaveIntervalMs: number;
  authorName: string;
  showExtendedBar: boolean;
  spellCheckOnType: boolean;
  aramaicStrictness: AramaicStrictness;
  keybindings: Record<string, string>;
}

export interface RecoveryJournal {
  cleanShutdown: boolean;
  timestamp: number;
  activeDocId: string | null;
  documents: KtavDocument[];
}

export interface PersistedWorkspace {
  version: number;
  savedAt?: number;
  documents: KtavDocument[];
  activeDocId: string;
  archive: ArchiveEntry[];
  stickyNotes: StickyNote[];
  comments: DocComment[];
  macros: KtavMacro[];
  clips: QuickClip[];
  customDictionary: string[];
  settings: WorkspaceSettings;
}

export interface OpenFileResult {
  canceled: boolean;
  fileName?: string;
  filePath?: string | null;
  extension?: string;
  data?: Uint8Array;
  text?: string;
}

export interface OtzariaBridgeInfo {
  available: boolean;
  port: number;
  paired: boolean;
  pairingCode: string | null;
}

export interface OtzariaSelectionPayload {
  text: string;
  bookTitle: string;
  bookId: string;
  reference: string;
  receivedAt: number;
}

export interface SaveFileResult {
  canceled: boolean;
  filePath?: string | null;
  fileName?: string;
}

export interface ActiveFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
  align: 'right' | 'center' | 'left' | 'justify';
  direction: DocDirection;
  blockTag: string;
  fontName: string;
  fontSizePt: string;
  foreColor: string;
  backColor: string;
  orderedList: boolean;
  unorderedList: boolean;
  inTable: boolean;
}

export interface HeadingOutlineItem {
  id: string;
  level: number;
  text: string;
  index: number;
}

export interface SpellIssue {
  word: string;
  clean: string;
  language: SpellLanguage;
  count: number;
  suggestions: string[];
}

declare global {
  interface Window {
    _torahDict?: Set<string>;
    mammoth?: {
      convertToHtml: (
        input: { arrayBuffer: ArrayBuffer },
        options?: Record<string, unknown>
      ) => Promise<{ value: string; messages: Array<{ type: string; message: string }> }>;
    };
    ktavElectron?: {
      isElectron: true;
      platform: string;
      appVersion: string;
      checkForUpdates: () => Promise<{
        supported: boolean;
        available: boolean;
        currentVersion: string;
        latestVersion?: string | null;
        releaseStatus?: 'not-published';
        releaseName?: string;
        releaseNotes?: string;
        releaseUrl?: string;
        reason?: string;
        installerName?: string | null;
      }>;
      downloadUpdate: () => Promise<{ downloaded: boolean; version: string; fileName: string; verified: boolean }>;
      cancelUpdateDownload: () => Promise<boolean>;
      checkUpdateInstallSafety: () => Promise<{ canInstall: boolean; reason: string | null }>;
      installUpdate: () => Promise<{ started: boolean }>;
      onUpdateProgress: (cb: (progress: { percent: number | null; transferred: number; total: number }) => void) => () => void;
      onUpdateAvailable: (cb: (info: { latestVersion: string; currentVersion: string }) => void) => () => void;
      loadEnglishDictionary: () => Promise<{ aff: string; dic: string }>;
      loadHebrewDictionary: () => Promise<{ aff: string; dic: string }>;
      loadWorkspace: () => Promise<PersistedWorkspace | null>;
      saveWorkspace: (data: PersistedWorkspace) => Promise<void>;
      loadBackups: () => Promise<BackupSnapshot[]>;
      saveBackup: (snapshot: BackupSnapshot) => Promise<void>;
      deleteBackup: (id: string) => Promise<void>;
      readRecovery: () => Promise<RecoveryJournal | null>;
      writeRecovery: (journal: RecoveryJournal) => Promise<void>;
      clearRecovery: () => Promise<void>;
      openFileDialog: () => Promise<OpenFileResult>;
      readFileByPath: (filePath: string) => Promise<OpenFileResult>;
      saveFileDialog: (opts: {
        defaultName: string;
        format: 'docx' | 'ktav' | 'html' | 'txt' | 'pdf';
        data: Uint8Array;
        existingPath?: string | null;
      }) => Promise<SaveFileResult>;
      printDocument: () => Promise<void>;
      printToPdf: (options: { pageSize: PageSize }) => Promise<Uint8Array>;
      openKitveiHakodesh: () => Promise<string>;
      getSystemTheme: () => Promise<'light' | 'dark'>;
      openOtzariaReference: (reference: string) => Promise<boolean>;
      getOtzariaBridgeInfo: () => Promise<OtzariaBridgeInfo>;
      resetOtzariaBridge: () => Promise<OtzariaBridgeInfo>;
      onOtzariaSelection: (cb: (selection: OtzariaSelectionPayload) => void) => () => void;
      onSystemThemeChange: (cb: (theme: 'light' | 'dark') => void) => () => void;
      onOpenExternalFile: (cb: (filePath: string) => void) => () => void;
      onAppBeforeClose: (cb: () => Promise<void> | void) => () => void;
      confirmCloseReady: () => void;
    };
  }
}
