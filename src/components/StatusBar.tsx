import { useUiText } from '../services/uiLanguage';
import React from 'react';
import { Minus, Plus } from 'lucide-react';
import type { DocDirection, PageSize, SpellMode } from '../types/ktav';

interface StatusBarProps {
  saveStatus: string;
  pages: number;
  words: number;
  chars: number;
  isTrackChanges: boolean;
  spellMode: SpellMode;
  spellIssueCount: number;
  paragraphDirection: DocDirection;
  pageSize: PageSize;
  zoom: number;
  onToggleSpellDrawer: () => void;
  onToggleParagraphDir: () => void;
  onZoomChange: (nextZoom: number) => void;
}

const SPELL_MODE_TEXT: Record<SpellMode, string> = {
  auto: 'Auto',
  he: 'Hebrew',
  arc: 'Aramaic',
  en: 'English',
  off: 'Off',
};

export const StatusBar: React.FC<StatusBarProps> = ({
  saveStatus,
  pages,
  words,
  chars,
  isTrackChanges,
  spellMode,
  spellIssueCount,
  paragraphDirection,
  pageSize,
  zoom,
  onToggleSpellDrawer,
  onToggleParagraphDir,
  onZoomChange,
}) => {
  const t = useUiText();
  return (
  <footer className="ktav-no-print h-7 bg-surface border-t border-line px-3 flex items-center justify-between text-[11.5px] text-muted select-none shrink-0">
    <div className="flex items-center gap-2 min-w-0 truncate tabular-nums">
      <span title={t('Workspace autosave status')} className={saveStatus === 'Saved' ? 'text-muted' : 'text-accent font-medium'}>
        {t(saveStatus)}
      </span>
      <span aria-hidden="true">·</span>
      <span>
        {pages} {t(pages === 1 ? 'page' : 'pages')}
      </span>
      <span aria-hidden="true">·</span>
      <span>{words.toLocaleString()} {t('words')}</span>
      <span aria-hidden="true">·</span>
      <span className="hidden sm:inline">{chars.toLocaleString()} {t('characters')}</span>
      {isTrackChanges && (
        <>
          <span aria-hidden="true">·</span>
          <span className="text-accent">{t('Tracking changes')}</span>
        </>
      )}
    </div>

    <div className="flex items-center gap-2 shrink-0 tabular-nums">
      <button
        type="button"
        onClick={onToggleSpellDrawer}
        className="hover:text-ink transition-colors whitespace-nowrap"
        title={t("Open Spell-Check language & review panel")}
      >
        {t('Spell:')} {t(SPELL_MODE_TEXT[spellMode])}
        {spellMode !== 'off' && spellIssueCount > 0 ? ` (${spellIssueCount})` : ''}
      </button>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={onToggleParagraphDir}
        className="hover:text-ink transition-colors whitespace-nowrap"
        title={t("Toggle current paragraph direction")}
      >
        {t(paragraphDirection === 'rtl' ? 'RTL (Hebrew)' : 'LTR (English)')}
      </button>
      <span aria-hidden="true">·</span>
      <span>{pageSize}</span>
      <span aria-hidden="true">·</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onZoomChange(Math.max(50, zoom - 10))}
          className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-surface-subtle hover:text-ink"
          aria-label={t("Zoom out")}
        >
          <Minus className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onZoomChange(100)}
          className="w-9 text-center hover:text-ink"
          title={t("Reset zoom to 100%")}
        >
          {zoom}%
        </button>
        <button
          type="button"
          onClick={() => onZoomChange(Math.min(200, zoom + 10))}
          className="w-4 h-4 inline-flex items-center justify-center rounded hover:bg-surface-subtle hover:text-ink"
          aria-label={t("Zoom in")}
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    </div>
  </footer>
  );
};
