import { useUiText } from '../services/uiLanguage';
import { KtavBrand } from './KtavBrand';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Archive,
  Bold,
  BookOpen,
  ChevronDown,
  CircleHelp,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Moon,
  Paintbrush,
  PilcrowLeft,
  PilcrowRight,
  Redo2,
  Save,
  Search,
  SlidersHorizontal,
  SpellCheck,
  StickyNote as StickyNoteIcon,
  Strikethrough,
  Subscript,
  Sun,
  Superscript,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import type {
  ActiveFormatState,
  DocDirection,
  DrawerKind,
  KtavDocument,
  QuickClip,
  SpellMode,
  WorkspaceSettings,
} from '../types/ktav';
import { FONT_SIZES_PT, LINE_HEIGHT_OPTIONS } from '../services/defaults';
import { FontPicker } from './FontPicker';

export interface TopBarProps {
  doc: KtavDocument;
  format: ActiveFormatState;
  settings: WorkspaceSettings;
  resolvedDark: boolean;
  activeDrawer: DrawerKind;
  isReadMode: boolean;
  isFormatPainter: boolean;
  isRecordingMacro: boolean;
  isTrackChanges: boolean;
  isSpellMarked: boolean;
  clips: QuickClip[];
  canUndo: boolean;
  canRedo: boolean;
  onExec: (cmd: string, value?: string) => void;
  onSetFont: (font: string) => void;
  onSetFontSizePt: (pt: number) => void;
  onSetBlock: (tag: string) => void;
  onSetParagraphDir: (dir: DocDirection) => void;
  onSetDocDir: (dir: DocDirection) => void;
  onSetColumns: (columns: 1 | 2) => void;
  onSetLineHeight: (lh: number) => void;
  onIndent: (delta: 'in' | 'out') => void;
  onClearFormat: () => void;
  onToggleFormatPainter: () => void;
  onInsertText: (text: string) => void;
  onInsertImage: () => void;
  onInsertFootnote: () => void;
  onInsertEndnote: () => void;
  onMarkSource: () => void;
  onRefreshSourceIndex: () => void;
  onEditRunningHeader: () => void;
  onInsertPageBreak: () => void;
  onInsertRule: () => void;
  onInsertToc: () => void;
  onInsertHebrewDate: () => void;
  onInsertDate: () => void;
  onPastePlain: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onNewDoc: () => void;
  onOpenFile: () => void;
  onSaveWorkspace: () => void;
  onExport: (format: 'docx' | 'ktav' | 'html' | 'txt' | 'pdf', forceDialog?: boolean) => void;
  onCreateBackup: () => void;
  onSaveToArchive: () => void;
  onPrint: () => void;
  onOpenFind: (withReplace?: boolean) => void;
  onOpenDialog: (
    kind:
      | 'templates'
      | 'table'
      | 'link'
      | 'settings'
      | 'paragraph'
      | 'macros'
      | 'clips'
      | 'book'
      | 'kitvei'
      | 'about'
      | 'guide'
      | 'otzaria'
      | 'updates'
  ) => void;
  onToggleDrawer: (drawer: Exclude<DrawerKind, null>) => void;
  onToggleExtendedBar: () => void;
  onToggleTheme: () => void;
  onToggleDarkPaper: () => void;
  onToggleReadMode: () => void;
  onToggleSpellMarks: () => void;
  onSetSpellMode: (mode: SpellMode) => void;
  onToggleAutoSpell: () => void;
  onToggleTrackChanges: () => void;
  onToggleProtected: () => void;
  onToggleRecordMacro: () => void;
  onAddComment: () => void;
  onAcceptAllChanges: () => void;
  onRejectAllChanges: () => void;
  onZoomChange: (zoom: number) => void;
  onTableAction: (action: 'addRow' | 'delRow' | 'addCol' | 'delCol' | 'delTable') => void;
}

type MenuId = 'file' | 'edit' | 'insert' | 'format' | 'tools' | 'view' | null;

interface MenuItemDef {
  items?: MenuItemDef[];
  label: string;
  shortcut?: string;
  onClick?: () => void;
  divider?: boolean;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

const TEXT_COLORS = [
  '#181a1f',
  '#1f4b7a',
  '#7f1d1d',
  '#166534',
  '#92400e',
  '#5b21b6',
  '#475569',
  '#dc2626',
];

const HIGHLIGHT_COLORS = [
  'transparent',
  '#fef08a',
  '#fed7aa',
  '#bbf7d0',
  '#bfdbfe',
  '#e9d5ff',
  '#fecaca',
];

export const TopBar: React.FC<TopBarProps> = (props) => {
  const t = useUiText();
  const {
    doc,
    format,
    settings,
    resolvedDark,
    activeDrawer,
    isReadMode,
    isFormatPainter,
    isRecordingMacro,
    isTrackChanges,
    isSpellMarked,
    clips,
    canUndo,
    canRedo,
  } = props;

  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const focusMenuOnChange = useRef(false);
  useEffect(() => {
    if (!focusMenuOnChange.current) return;
    focusMenuOnChange.current = false;
    menuPanelRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [openGroup]);
  const [openPopover, setOpenPopover] = useState<'color' | 'highlight' | 'spacing' | 'clips' | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const togglePopover = (
    kind: 'color' | 'highlight' | 'spacing' | 'clips',
    trigger: HTMLElement,
    estimatedWidth = 220
  ) => {
    if (openPopover === kind) {
      setOpenPopover(null);
      setPopoverPos(null);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - estimatedWidth - margin));
    setPopoverPos({ top: rect.bottom + 4, left });
    setOpenPopover(kind);
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        barRef.current &&
        !barRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpenGroup(null);
        setOpenMenu(null);
        setOpenPopover(null);
        setPopoverPos(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenGroup(null);
        setOpenMenu(null);
        setOpenPopover(null);
        setPopoverPos(null);
      }
    };
    const onResize = () => {
      setOpenPopover(null);
      setPopoverPos(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const menus: Record<Exclude<MenuId, null>, MenuItemDef[]> = {
    file: [
      { label: 'New Document', shortcut: 'Ctrl+N', onClick: props.onNewDoc },
      { label: 'New from Template…', onClick: () => props.onOpenDialog('templates') },
      { divider: true, label: '' },
      { label: 'Open File (.docx, .ktav, .html, .txt)…', shortcut: 'Ctrl+O', onClick: props.onOpenFile },
      { label: 'Save Workspace', onClick: props.onSaveWorkspace },
      { label: 'Back Up and Archive', items: [
        { label: 'Create Backup Snapshot', onClick: props.onCreateBackup },
        { label: 'Save Copy to Archive', onClick: props.onSaveToArchive },
      ] },
      { divider: true, label: '' },
      { label: 'Export', items: [
        { label: 'Export as Word (.docx)…', onClick: () => props.onExport('docx', false) },
        { label: 'Save As Word (.docx)…', shortcut: 'Ctrl+Shift+S', onClick: () => props.onExport('docx', true) },
        { label: 'Export Native (.ktav)…', onClick: () => props.onExport('ktav', true) },
        { label: 'Export Standalone HTML…', onClick: () => props.onExport('html', true) },
        { label: 'Export Plain Text (.txt)…', onClick: () => props.onExport('txt', true) },
        { label: 'Export PDF…', onClick: () => props.onExport('pdf', true) },
      ] },
      { divider: true, label: '' },
      { label: 'Settings…', onClick: () => props.onOpenDialog('settings') },
      { label: 'Page Setup & Defaults…', onClick: () => props.onOpenDialog('paragraph') },
      { label: 'Otzaria Connection…', onClick: () => props.onOpenDialog('otzaria') },
      { label: 'Print…', shortcut: 'Ctrl+P', onClick: props.onPrint },
    ],
    edit: [
      { label: 'Undo', shortcut: 'Ctrl+Z', onClick: props.onUndo, disabled: !canUndo },
      { label: 'Redo', shortcut: 'Ctrl+Y', onClick: props.onRedo, disabled: !canRedo },
      { divider: true, label: '' },
      { label: 'Cut', shortcut: 'Ctrl+X', onClick: () => props.onExec('cut') },
      { label: 'Copy', shortcut: 'Ctrl+C', onClick: () => props.onExec('copy') },
      { label: 'Paste Plain Text', shortcut: 'Ctrl+Shift+V', onClick: props.onPastePlain },
      { label: 'Select All', shortcut: 'Ctrl+A', onClick: () => props.onExec('selectAll') },
      { divider: true, label: '' },
      { label: 'Find…', shortcut: 'Ctrl+F', onClick: () => props.onOpenFind(false) },
      { label: 'Find & Replace…', shortcut: 'Ctrl+H', onClick: () => props.onOpenFind(true) },
      { label: 'Search All Local Documents…', onClick: () => props.onToggleDrawer('search') },
    ],
    insert: [
      { label: 'Image from Disk…', onClick: props.onInsertImage },
      { label: 'Table…', onClick: () => props.onOpenDialog('table') },
      { label: 'Link / Cross-Reference…', onClick: () => props.onOpenDialog('link') },
      { divider: true, label: '' },
      { label: 'Sefer Production', items: [
        { label: 'Source Footnote', shortcut: 'Ctrl+Alt+F', onClick: props.onInsertFootnote },
        { label: 'Editorial Endnote', onClick: props.onInsertEndnote },
        { label: 'Edit Running Header', onClick: props.onEditRunningHeader },
        { label: 'Mark Selected Reference', onClick: props.onMarkSource },
        { label: 'Insert or Refresh Source Index', onClick: props.onRefreshSourceIndex },
      ] },
      { label: 'Inline Comment', onClick: props.onAddComment },
      { label: 'Table of Contents', onClick: props.onInsertToc },
      { divider: true, label: '' },
      { label: 'Page Break', onClick: props.onInsertPageBreak },
      { label: 'Horizontal Rule', onClick: props.onInsertRule },
      { divider: true, label: '' },
      { label: 'Hebrew Marks and Dates', items: [
        { label: 'Hebrew Gershayim (״)', onClick: () => props.onInsertText('״') },
        { label: 'Hebrew Geresh (׳)', onClick: () => props.onInsertText('׳') },
        { label: 'Hebrew Maqaf (־)', onClick: () => props.onInsertText('־') },
        { label: 'Hebrew Date', onClick: props.onInsertHebrewDate },
        { label: 'Gregorian Date', onClick: props.onInsertDate },
      ] },
      { label: 'Quick Clips…', onClick: () => props.onOpenDialog('clips') },
    ],
    format: [
      { label: 'Text Style', items: [
        { label: 'Bold', shortcut: 'Ctrl+B', checked: format.bold, onClick: () => props.onExec('bold') },
        { label: 'Italic', shortcut: 'Ctrl+I', checked: format.italic, onClick: () => props.onExec('italic') },
        { label: 'Underline', shortcut: 'Ctrl+U', checked: format.underline, onClick: () => props.onExec('underline') },
        { label: 'Strikethrough', checked: format.strike, onClick: () => props.onExec('strikeThrough') },
        { label: 'Superscript', checked: format.superscript, onClick: () => props.onExec('superscript') },
        { label: 'Subscript', checked: format.subscript, onClick: () => props.onExec('subscript') },
      ] },
      { label: 'Direction and Columns', items: [
        { label: 'Paragraph: Right-to-Left (Hebrew)', shortcut: 'Ctrl+Shift+R', checked: format.direction === 'rtl', onClick: () => props.onSetParagraphDir('rtl') },
        { label: 'Paragraph: Left-to-Right (English)', shortcut: 'Ctrl+Shift+L', checked: format.direction === 'ltr', onClick: () => props.onSetParagraphDir('ltr') },
        { label: 'Document Default: RTL', checked: doc.direction === 'rtl', onClick: () => props.onSetDocDir('rtl') },
        { label: 'Document Default: LTR', checked: doc.direction === 'ltr', onClick: () => props.onSetDocDir('ltr') },
        { label: 'One Text Column', checked: (doc.columns ?? 1) === 1, onClick: () => props.onSetColumns(1) },
        { label: 'Two Text Columns', checked: doc.columns === 2, onClick: () => props.onSetColumns(2) },
      ] },
      { label: 'Paragraph Styles', items: [
        { label: 'Normal Paragraph', checked: format.blockTag === 'p', onClick: () => props.onSetBlock('p') },
        { label: 'Heading 1', checked: format.blockTag === 'h1', onClick: () => props.onSetBlock('h1') },
        { label: 'Heading 2', checked: format.blockTag === 'h2', onClick: () => props.onSetBlock('h2') },
        { label: 'Heading 3', checked: format.blockTag === 'h3', onClick: () => props.onSetBlock('h3') },
        { label: 'Block Quote', checked: format.blockTag === 'blockquote', onClick: () => props.onSetBlock('blockquote') },
      ] },
      { label: 'Format Painter', checked: isFormatPainter, onClick: props.onToggleFormatPainter },
      { label: 'Clear Formatting', onClick: props.onClearFormat },
      { label: 'Paragraph & Page Layout…', onClick: () => props.onOpenDialog('paragraph') },
      { label: 'Torah Formatting', items: [
        { label: 'Torah Formatting: Bold First Word', onClick: () => props.onExec('ktav:torah:first-word-bold') },
        { label: 'Torah Formatting: Hanging Indent', onClick: () => props.onExec('ktav:torah:hanging-indent') },
        { label: 'Torah Formatting: Double Hanging Indent', onClick: () => props.onExec('ktav:torah:double-hanging-indent') },
        { label: 'Torah Formatting: Center Last Line', onClick: () => props.onExec('ktav:torah:center-last-line') },
      ] },
      { label: 'Paragraph and Line Spacing', items: [
        { label: 'Paragraph Spacing: Increase Before', onClick: () => props.onExec('ktav:torah:space-before-plus') },
        { label: 'Paragraph Spacing: Decrease Before', onClick: () => props.onExec('ktav:torah:space-before-minus') },
        { label: 'Paragraph Spacing: Reset Before', onClick: () => props.onExec('ktav:torah:space-before-reset') },
        { label: 'Paragraph Spacing: Increase After', onClick: () => props.onExec('ktav:torah:space-after-plus') },
        { label: 'Paragraph Spacing: Decrease After', onClick: () => props.onExec('ktav:torah:space-after-minus') },
        { label: 'Paragraph Spacing: Reset After', onClick: () => props.onExec('ktav:torah:space-after-reset') },
        { label: 'Line Spacing: Increase', onClick: () => props.onExec('ktav:torah:line-spacing-plus') },
        { label: 'Line Spacing: Decrease', onClick: () => props.onExec('ktav:torah:line-spacing-minus') },
        { label: 'Line Spacing: Reset', onClick: () => props.onExec('ktav:torah:line-spacing-reset') },
      ] },
      { label: 'Word and Character Spacing', items: [
        { label: 'Word Spacing: Increase', onClick: () => props.onExec('ktav:torah:word-spacing-plus') },
        { label: 'Word Spacing: Decrease', onClick: () => props.onExec('ktav:torah:word-spacing-minus') },
        { label: 'Word Spacing: Reset', onClick: () => props.onExec('ktav:torah:word-spacing-reset') },
        { label: 'Character Spacing: Increase', onClick: () => props.onExec('ktav:torah:character-spacing-plus') },
        { label: 'Character Spacing: Decrease', onClick: () => props.onExec('ktav:torah:character-spacing-minus') },
        { label: 'Character Spacing: Reset', onClick: () => props.onExec('ktav:torah:character-spacing-reset') },
        { label: 'Character Width: Wider', onClick: () => props.onExec('ktav:torah:character-scale-wider') },
        { label: 'Character Width: Narrower', onClick: () => props.onExec('ktav:torah:character-scale-narrower') },
        { label: 'Character Width: Reset', onClick: () => props.onExec('ktav:torah:character-scale-reset') },
      ] },
      ...(format.inTable ? [{ label: 'Table Layout', items: [
        { label: 'Table: Insert Row Below', onClick: () => props.onTableAction('addRow') },
        { label: 'Table: Insert Column', onClick: () => props.onTableAction('addCol') },
        { label: 'Table: Delete Row', onClick: () => props.onTableAction('delRow') },
        { label: 'Table: Delete Column', onClick: () => props.onTableAction('delCol') },
        { label: 'Table: Delete Table', danger: true, onClick: () => props.onTableAction('delTable') },
      ] }] : []),
    ],
    tools: [
      { label: 'Spell-Check Review Panel', onClick: () => props.onToggleDrawer('spellcheck') },
      { label: 'Spelling Options', items: [
        { label: 'Auto-Check While Typing', checked: settings.spellCheckOnType, onClick: props.onToggleAutoSpell },
        { label: 'Show Spelling Underlines', checked: isSpellMarked, onClick: props.onToggleSpellMarks },
        { label: 'Spell Language: Auto (All)', checked: (doc.spellMode || 'auto') === 'auto', onClick: () => props.onSetSpellMode('auto') },
        { label: 'Spell Language: Hebrew · לשון הקודש', checked: doc.spellMode === 'he', onClick: () => props.onSetSpellMode('he') },
        { label: 'Spell Language: Aramaic · ארמית', checked: doc.spellMode === 'arc', onClick: () => props.onSetSpellMode('arc') },
        { label: 'Spell Language: English', checked: doc.spellMode === 'en', onClick: () => props.onSetSpellMode('en') },
        { label: 'Spell Language: Off for Document', checked: doc.spellMode === 'off', onClick: () => props.onSetSpellMode('off') },
      ] },
      { label: 'Macros and Clips', items: [
        { label: isRecordingMacro ? 'Stop Recording Macro' : 'Record Macro', checked: isRecordingMacro, onClick: props.onToggleRecordMacro },
        { label: 'Macros & Keyboard Shortcuts…', onClick: () => props.onOpenDialog('macros') },
        { label: 'Manage Quick Clips…', onClick: () => props.onOpenDialog('clips') },
      ] },
      { label: 'Review Changes', items: [
        { label: 'Track Changes', checked: isTrackChanges, onClick: props.onToggleTrackChanges },
        { label: 'Accept All Tracked Changes', onClick: props.onAcceptAllChanges },
        { label: 'Reject All Tracked Changes', onClick: props.onRejectAllChanges },
      ] },
      { label: 'Protect Document (Read-Only)', checked: doc.protected, onClick: props.onToggleProtected },
      { label: 'Book Compiler (Merge Docs)…', onClick: () => props.onOpenDialog('book') },
      { label: 'Kitvei Hakodesh — Sefer Library…', onClick: () => props.onOpenDialog('kitvei') },
      { label: 'Archive and Backups', items: [
        { label: 'Document Archive', onClick: () => props.onToggleDrawer('archive') },
        { label: 'Backups & Recovery History', onClick: () => props.onToggleDrawer('backups') },
      ] },
      { label: 'User Guide…', onClick: () => props.onOpenDialog('guide') },
      { label: 'Check for Updates…', onClick: () => props.onOpenDialog('updates') },
      { label: 'About Ktav (כתב)…', onClick: () => props.onOpenDialog('about') },
    ],
    view: [
      { label: 'Extended Formatting Strip', checked: settings.showExtendedBar, onClick: props.onToggleExtendedBar },
      { label: 'Focus / Read Mode', shortcut: 'F11', checked: isReadMode, onClick: props.onToggleReadMode },
      { divider: true, label: '' },
      { label: 'Document Outline', checked: activeDrawer === 'outline', onClick: () => props.onToggleDrawer('outline') },
      { label: 'Sticky Notes', checked: activeDrawer === 'notes', onClick: () => props.onToggleDrawer('notes') },
      { label: 'Comments', checked: activeDrawer === 'comments', onClick: () => props.onToggleDrawer('comments') },
      { label: 'Cross-Document Search', checked: activeDrawer === 'search', onClick: () => props.onToggleDrawer('search') },
      { divider: true, label: '' },
      { label: 'Dark Theme', checked: resolvedDark, onClick: props.onToggleTheme },
      { label: 'Dark Paper in Dark Mode', checked: settings.darkPaper, disabled: !resolvedDark, onClick: props.onToggleDarkPaper },
      { divider: true, label: '' },
      { label: 'Zoom', items: [
        { label: 'Zoom 75%', checked: settings.zoom === 75, onClick: () => props.onZoomChange(75) },
        { label: 'Zoom 100%', checked: settings.zoom === 100, onClick: () => props.onZoomChange(100) },
        { label: 'Zoom 125%', checked: settings.zoom === 125, onClick: () => props.onZoomChange(125) },
        { label: 'Zoom 150%', checked: settings.zoom === 150, onClick: () => props.onZoomChange(150) },
      ] },
    ],
  };

  const activeGroup = openMenu ? menus[openMenu].find((item) => item.label === openGroup && item.items) : undefined;

  const iconBtn = (active = false, disabled = false) =>
    `inline-flex items-center justify-center w-7 h-7 rounded text-xs transition-colors shrink-0 ${
      disabled
        ? 'opacity-35 cursor-not-allowed'
        : active
          ? 'bg-accent-soft text-accent font-semibold'
          : 'text-muted hover:text-ink hover:bg-surface-subtle'
    }`;

  const renderTip = (
    label: string,
    child: React.ReactNode,
    opts?: { shortcut?: string; align?: 'center' | 'end'; wideOnly?: boolean }
  ) => {
    const posClass =
      opts?.align === 'end' ? 'end-0' : 'left-1/2 -translate-x-1/2';
    return (
      <span className={`relative shrink-0 group/tip ${opts?.wideOnly ? 'hidden min-[960px]:inline-flex' : 'inline-flex'}`}>
        {child}
        <span
          role="tooltip"
          className={`pointer-events-none absolute top-full mt-1.5 ${posClass} z-[220] px-2 py-1 rounded border border-line bg-ink text-surface text-[11px] font-medium leading-tight whitespace-nowrap shadow-md opacity-0 translate-y-0.5 transition-all duration-120 group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0 flex items-center gap-1.5`}
        >
          <span>{t(label)}</span>
          {opts?.shortcut && (
            <span dir="ltr" className="text-[10px] opacity-70 tabular-nums">{opts.shortcut}</span>
          )}
        </span>
      </span>
    );
  };

  return (
    <div ref={barRef} className="ktav-no-print select-none shrink-0 z-30">
      {/* Primary minimal distraction-free top bar */}
      <header className="h-11 bg-surface border-b border-line px-3 flex items-center justify-between gap-3">
        {/* Left: Brand + 6 Menus */}
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => props.onOpenDialog('about')}
            className="flex items-center gap-2 pe-2.5 me-1 border-e border-line text-ink hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
            title={t("About Ktav (כתב)")}
          >
            <KtavBrand compact />
          </button>

          {(['file', 'edit', 'insert', 'format', 'tools', 'view'] as const).map((mId) => (
            <div key={mId} className="relative">
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpenPopover(null);
                  setOpenGroup(null);
                  setOpenMenu(openMenu === mId ? null : mId);
                }}
                onMouseEnter={() => {
                  if (openMenu && openMenu !== mId) {
                    setOpenGroup(null);
                    setOpenMenu(mId);
                  }
                }}
                className={`px-2 py-1 text-[12.5px] font-medium rounded capitalize transition-colors whitespace-nowrap shrink-0 ${
                  openMenu === mId
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                {t(mId)}
              </button>

              {openMenu === mId && (
                <div
                  ref={menuPanelRef}
                  role="menu"
                  className="absolute start-0 top-full mt-1 w-64 bg-surface border border-line rounded-md shadow-lg py-1 z-50 max-h-[80vh] overflow-y-auto"
                >
                  {activeGroup && (
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={t('Back to menu')}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        focusMenuOnChange.current = event.detail === 0;
                        setOpenGroup(null);
                      }}
                      className="w-full px-3 py-2 text-start text-[12.5px] font-semibold flex items-center gap-2 border-b border-line text-ink hover:bg-surface-subtle"
                    >
                      <ChevronDown className="w-3.5 h-3.5 rotate-90 rtl:-rotate-90 shrink-0" aria-hidden="true" />
                      {t(activeGroup.label)}
                    </button>
                  )}
                  {(activeGroup?.items ?? menus[mId]).map((item, idx) =>
                    item.divider ? (
                      <div key={idx} className="my-1 border-t border-line" />
                    ) : (
                      <button
                        key={idx}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          if (item.items) {
                            focusMenuOnChange.current = event.detail === 0;
                            setOpenGroup(item.label);
                            return;
                          }
                          setOpenGroup(null);
                          setOpenMenu(null);
                          item.onClick?.();
                        }}
                        className={`w-full px-3 py-1.5 text-start text-[12.5px] flex items-center justify-between gap-3 transition-colors ${
                          item.disabled
                            ? 'opacity-40 cursor-not-allowed'
                            : item.danger
                              ? 'text-danger hover:bg-danger-soft'
                              : 'text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-3 text-[11px] text-accent font-semibold inline-block text-center">
                            {item.checked ? '✓' : ''}
                          </span>
                          <span>{t(item.label)}</span>
                        </span>
                        {item.items && <ChevronDown className="w-3.5 h-3.5 -rotate-90 rtl:rotate-90 shrink-0" aria-hidden="true" />}
                        {item.shortcut && (
                          <span dir="ltr" className="text-[11px] text-muted tabular-nums shrink-0">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Center: Essential minimal formatting strip */}
        {!isReadMode && (
          <div className="hidden lg:flex items-center gap-0.5 px-2 border-x border-line min-w-0 overflow-x-auto">
            <button
              type="button"
              onClick={props.onUndo}
              disabled={!canUndo}
              className={iconBtn(false, !canUndo)}
              title={t("Undo (Ctrl+Z)")}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onRedo}
              disabled={!canRedo}
              className={iconBtn(false, !canRedo)}
              title={t("Redo (Ctrl+Y)")}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <select
              aria-label={t("Paragraph style")}
              value={format.blockTag}
              onChange={(e) => props.onSetBlock(e.target.value)}
              className="h-7 px-1.5 text-[12px] bg-transparent hover:bg-surface-subtle rounded text-ink border border-transparent focus:border-line cursor-pointer shrink-0"
            >
              <option value="p">{t('Normal')}</option>
              <option value="h1">{t('Heading 1')}</option>
              <option value="h2">{t('Heading 2')}</option>
              <option value="h3">{t('Heading 3')}</option>
              <option value="blockquote">{t('Quote')}</option>
            </select>

            <FontPicker value={format.fontName} onChange={props.onSetFont} compact />

            <select
              aria-label={t("Font size")}
              value={format.fontSizePt}
              onChange={(e) => props.onSetFontSizePt(Number(e.target.value))}
              className="h-7 w-13 px-1 text-[12px] bg-transparent hover:bg-surface-subtle rounded text-ink border border-transparent focus:border-line cursor-pointer tabular-nums shrink-0"
            >
              {FONT_SIZES_PT.map((sz) => (
                <option key={sz} value={String(sz)}>
                  {sz}
                </option>
              ))}
            </select>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('bold')}
              className={iconBtn(format.bold)}
              title={t("Bold (Ctrl+B)")}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('italic')}
              className={iconBtn(format.italic)}
              title={t("Italic (Ctrl+I)")}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('underline')}
              className={iconBtn(format.underline)}
              title={t("Underline (Ctrl+U)")}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onSetParagraphDir('rtl')}
              className={iconBtn(format.direction === 'rtl')}
              title={t("Right-to-Left Hebrew Paragraph (Ctrl+Shift+R)")}
            >
              <PilcrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onSetParagraphDir('ltr')}
              className={iconBtn(format.direction === 'ltr')}
              title={t("Left-to-Right English Paragraph (Ctrl+Shift+L)")}
            >
              <PilcrowRight className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('justifyRight')}
              className={iconBtn(format.align === 'right')}
              title={t("Align Right")}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('justifyCenter')}
              className={iconBtn(format.align === 'center')}
              title={t("Align Center")}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('justifyLeft')}
              className={iconBtn(format.align === 'left')}
              title={t("Align Left")}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('justifyFull')}
              className={iconBtn(format.align === 'justify')}
              title={t("Justify")}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('insertUnorderedList')}
              className={iconBtn(format.unorderedList)}
              title={t("Bulleted List")}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onExec('insertOrderedList')}
              className={iconBtn(format.orderedList)}
              title={t("Numbered List")}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-line mx-1 shrink-0" />

            <button
              type="button"
              onClick={props.onToggleExtendedBar}
              className={iconBtn(settings.showExtendedBar)}
              title={t("Toggle Extended Formatting Strip")}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Right: Quiet Workspace Drawers + Theme + Export */}
        <div className="flex items-center gap-0.5 shrink-0">
          {doc.protected &&
            renderTip(
              'Document is Read-Only (click to unlock)',
              <button
                type="button"
                onClick={props.onToggleProtected}
                aria-label={t("Document is Read-Only (click to unlock)")}
                className="inline-flex items-center gap-1 px-2 h-7 text-[11.5px] text-warn hover:bg-surface-subtle rounded whitespace-nowrap shrink-0"
              >
                <Lock className="w-3 h-3" />
                <span>{t("Locked")}</span>
              </button>
            )}
          {isRecordingMacro &&
            renderTip(
              'Stop and save macro',
              <button
                type="button"
                onClick={props.onToggleRecordMacro}
                aria-label={t("Stop and save macro")}
                className="inline-flex items-center gap-1 px-2 h-7 text-[11.5px] text-danger bg-danger-soft rounded whitespace-nowrap shrink-0"
              >
                <span>{t("Stop Macro")}</span>
              </button>
            )}

          {renderTip(
            'Find in Document',
            <button
              type="button"
              onClick={() => props.onOpenFind(false)}
              className={iconBtn(false)}
              aria-label={t("Find in Document (Ctrl+F)")}
            >
              <Search className="w-3.5 h-3.5" />
            </button>,
            { shortcut: 'Ctrl+F', wideOnly: true }
          )}
          {renderTip(
            'Document Outline',
            <button
              type="button"
              onClick={() => props.onToggleDrawer('outline')}
              className={iconBtn(activeDrawer === 'outline')}
              aria-label={t("Document Outline")}
            >
              <ListTree className="w-3.5 h-3.5" />
            </button>,
            { wideOnly: true }
          )}
          {renderTip(
            'Sticky Notes',
            <button
              type="button"
              onClick={() => props.onToggleDrawer('notes')}
              className={iconBtn(activeDrawer === 'notes')}
              aria-label={t("Sticky Notes")}
            >
              <StickyNoteIcon className="w-3.5 h-3.5" />
            </button>,
            { wideOnly: true }
          )}
          {renderTip(
            'Comments',
            <button
              type="button"
              onClick={() => props.onToggleDrawer('comments')}
              className={iconBtn(activeDrawer === 'comments')}
              aria-label={t("Comments")}
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>,
            { wideOnly: true }
          )}
          {renderTip(
            'Spell-Check (EN · HE · ARC)',
            <button
              type="button"
              onClick={() => props.onToggleDrawer('spellcheck')}
              className={iconBtn(activeDrawer === 'spellcheck')}
              aria-label={t("Spell-Check (English, Hebrew, Aramaic)")}
            >
              <SpellCheck className="w-3.5 h-3.5" />
            </button>,
            { wideOnly: true }
          )}
          {renderTip(
            'Document Archive',
            <button
              type="button"
              onClick={() => props.onToggleDrawer('archive')}
              className={iconBtn(activeDrawer === 'archive')}
              aria-label={t("Document Archive")}
            >
              <Archive className="w-3.5 h-3.5" />
            </button>,
            { wideOnly: true }
          )}

          <span className="hidden min-[960px]:block w-px h-4 bg-line mx-1 shrink-0" />

          {renderTip(
            isReadMode ? 'Exit Focus Mode' : 'Focus / Read Mode',
            <button
              type="button"
              onClick={props.onToggleReadMode}
              className={iconBtn(isReadMode)}
              aria-label={t(isReadMode ? 'Exit Focus Mode (F11)' : 'Focus / Read Mode (F11)')}
            >
              {isReadMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>,
            { shortcut: 'F11', align: 'end' }
          )}
          {renderTip(
            resolvedDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
            <button
              type="button"
              onClick={props.onToggleTheme}
              className={iconBtn(false)}
              aria-label={t(resolvedDark ? 'Switch to Light Theme' : 'Switch to Dark Theme')}
            >
              {resolvedDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>,
            { align: 'end' }
          )}

          {renderTip(
            'User Guide',
            <button
              type="button"
              onClick={() => props.onOpenDialog('guide')}
              className={iconBtn()}
              aria-label={t('User Guide')}
              aria-keyshortcuts="F1"
            >
              <CircleHelp className="w-4 h-4" />
            </button>,
            { shortcut: 'F1', align: 'end' }
          )}

          {renderTip(
            'Save / Export Word Document (.docx)',
            <button
              type="button"
              onClick={() => props.onExport('docx', false)}
              aria-label={t("Save / Export Word Document (.docx)")}
              className="ms-1.5 inline-flex items-center gap-1.5 px-2.5 h-7 rounded bg-accent hover:bg-accent-hover text-white text-[12px] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t("Export DOCX")}</span>
            </button>,
            { align: 'end' }
          )}
        </div>
      </header>

      {/* Compact formatting strip for narrower windows (< 1024px) */}
      {!isReadMode && (
        <div className="flex lg:hidden h-9 bg-surface border-b border-line px-2.5 items-center gap-0.5 overflow-x-auto">
          <select
            aria-label={t("Paragraph style")}
            value={format.blockTag}
            onChange={(e) => props.onSetBlock(e.target.value)}
            className="h-7 px-1.5 text-[12px] bg-transparent hover:bg-surface-subtle rounded text-ink border border-transparent focus:border-line cursor-pointer shrink-0"
          >
            <option value="p">{t('Normal')}</option>
            <option value="h1">{t('Heading 1')}</option>
            <option value="h2">{t('Heading 2')}</option>
            <option value="h3">{t('Heading 3')}</option>
            <option value="blockquote">{t('Quote')}</option>
          </select>

          <FontPicker value={format.fontName} onChange={props.onSetFont} compact />

          <select
            aria-label={t("Font size")}
            value={format.fontSizePt}
            onChange={(e) => props.onSetFontSizePt(Number(e.target.value))}
            className="h-7 w-13 px-1 text-[12px] bg-transparent hover:bg-surface-subtle rounded text-ink border border-transparent focus:border-line cursor-pointer tabular-nums shrink-0"
          >
            {FONT_SIZES_PT.map((sz) => (
              <option key={sz} value={String(sz)}>
                {sz}
              </option>
            ))}
          </select>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('bold')}
            className={iconBtn(format.bold)}
            title={t("Bold (Ctrl+B)")}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('italic')}
            className={iconBtn(format.italic)}
            title={t("Italic (Ctrl+I)")}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('underline')}
            className={iconBtn(format.underline)}
            title={t("Underline (Ctrl+U)")}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onClick={props.onToggleExtendedBar}
            className={iconBtn(settings.showExtendedBar)}
            title={t("Toggle Extended Formatting Strip")}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Extended Formatting Strip */}
      {settings.showExtendedBar && !isReadMode && (
        <div className="h-9 bg-surface-subtle border-b border-line px-3 flex items-center gap-1 text-xs overflow-x-auto">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('strikeThrough')}
            className={iconBtn(format.strike)}
            title={t("Strikethrough")}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('superscript')}
            className={iconBtn(format.superscript)}
            title={t("Superscript")}
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onExec('subscript')}
            className={iconBtn(format.subscript)}
            title={t("Subscript")}
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          {/* Text Color Popover */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => togglePopover('color', e.currentTarget, 220)}
              className="inline-flex items-center gap-1 px-1.5 h-7 rounded text-muted hover:text-ink hover:bg-surface whitespace-nowrap"
              title={t("Text Color")}
            >
              <span className="font-bold text-[12px]" style={{ color: format.foreColor || '#181a1f' }}>
                A
              </span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {openPopover === 'color' &&
              popoverPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={popoverRef}
                  style={{ top: popoverPos.top, left: popoverPos.left }}
                  className="fixed p-2 bg-surface border border-line rounded-md shadow-lg flex items-center gap-1.5 z-[200]"
                >
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        props.onExec('foreColor', c);
                        setOpenPopover(null);
                      }}
                      className="w-5 h-5 rounded border border-line hover:scale-110 transition-transform"
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>,
                document.body
              )}
          </div>

          {/* Highlight Popover */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => togglePopover('highlight', e.currentTarget, 200)}
              className="inline-flex items-center gap-1 px-1.5 h-7 rounded text-muted hover:text-ink hover:bg-surface whitespace-nowrap"
              title={t("Text Highlight")}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <ChevronDown className="w-3 h-3" />
            </button>
            {openPopover === 'highlight' &&
              popoverPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={popoverRef}
                  style={{ top: popoverPos.top, left: popoverPos.left }}
                  className="fixed p-2 bg-surface border border-line rounded-md shadow-lg flex items-center gap-1.5 z-[200]"
                >
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        props.onExec('hiliteColor', c);
                        setOpenPopover(null);
                      }}
                      className="w-5 h-5 rounded border border-line hover:scale-110 transition-transform flex items-center justify-center text-[10px] text-muted"
                      style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                      title={c === 'transparent' ? 'No Highlight' : c}
                    >
                      {c === 'transparent' ? '×' : ''}
                    </button>
                  ))}
                </div>,
                document.body
              )}
          </div>

          {/* Line spacing */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => togglePopover('spacing', e.currentTarget, 160)}
              className="inline-flex items-center gap-1 px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap"
              title={t("Line Spacing")}
            >
              <span>{t("Spacing")}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {openPopover === 'spacing' &&
              popoverPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={popoverRef}
                  style={{ top: popoverPos.top, left: popoverPos.left }}
                  className="fixed w-40 bg-surface border border-line rounded-md shadow-lg py-1 z-[200]"
                >
                  {LINE_HEIGHT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        props.onSetLineHeight(opt.value);
                        setOpenPopover(null);
                      }}
                      className="w-full px-3 py-1.5 text-start text-[12px] text-ink hover:bg-surface-subtle"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>,
                document.body
              )}
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onIndent('in')}
            className={iconBtn(false)}
            title={t("Increase Indent")}
          >
            <IndentIncrease className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onIndent('out')}
            className={iconBtn(false)}
            title={t("Decrease Indent")}
          >
            <IndentDecrease className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={props.onToggleFormatPainter}
            className={iconBtn(isFormatPainter)}
            title={t("Format Painter")}
          >
            <Paintbrush className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={props.onClearFormat}
            className={iconBtn(false)}
            title={t("Clear Formatting")}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onClick={() => props.onOpenDialog('table')}
            className="inline-flex items-center gap-1 px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap shrink-0"
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>{t("Table")}</span>
          </button>
          <button
            type="button"
            onClick={props.onInsertImage}
            className="inline-flex items-center gap-1 px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{t("Image")}</span>
          </button>
          <button
            type="button"
            onClick={props.onInsertFootnote}
            className="px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap shrink-0"
          >
            {t("Footnote")}
          </button>
          <button
            type="button"
            onClick={props.onInsertPageBreak}
            className="px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap shrink-0"
          >
            Page Break
          </button>

          <span className="w-px h-4 bg-line mx-1 shrink-0" />

          {/* Hebrew punctuation helpers */}
          <span className="text-[11px] text-muted px-1 whitespace-nowrap shrink-0">{t("Hebrew:")}</span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onInsertText('״')}
            className="px-2 h-6 rounded border border-line bg-surface text-ink hover:border-accent text-[13px] leading-none shrink-0"
            title={t("Insert Hebrew Gershayim (״)")}
          >
            ״
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onInsertText('׳')}
            className="px-2 h-6 rounded border border-line bg-surface text-ink hover:border-accent text-[13px] leading-none shrink-0"
            title={t("Insert Hebrew Geresh (׳)")}
          >
            ׳
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onInsertText('־')}
            className="px-2 h-6 rounded border border-line bg-surface text-ink hover:border-accent text-[13px] leading-none shrink-0"
            title={t("Insert Hebrew Maqaf (־)")}
          >
            ־
          </button>

          {/* Quick Clips Popover */}
          <div className="relative ms-1">
            <button
              type="button"
              onClick={(e) => togglePopover('clips', e.currentTarget, 192)}
              className="inline-flex items-center gap-1 px-2 h-7 rounded text-[11.5px] text-muted hover:text-ink hover:bg-surface whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t("Clips")}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {openPopover === 'clips' &&
              popoverPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={popoverRef}
                  style={{ top: popoverPos.top, left: popoverPos.left }}
                  className="fixed w-48 bg-surface border border-line rounded-md shadow-lg py-1 z-[200]"
                >
                  {clips.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        props.onInsertText(clip.content);
                        setOpenPopover(null);
                      }}
                      className="w-full px-3 py-1.5 text-start text-[12.5px] text-ink hover:bg-surface-subtle flex items-center justify-between gap-2"
                    >
                      <span className="text-[11px] text-muted truncate">{clip.label}</span>
                      <span dir="rtl" className="font-medium truncate">
                        {clip.content}
                      </span>
                    </button>
                  ))}
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenPopover(null);
                      props.onOpenDialog('clips');
                    }}
                    className="w-full px-3 py-1.5 text-start text-[11.5px] text-accent hover:bg-surface-subtle"
                  >
                    {t("Manage Clips…")}
                  </button>
                </div>,
                document.body
              )}
          </div>
        </div>
      )}
    </div>
  );
};
