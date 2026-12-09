import { useUiText } from '../services/uiLanguage';
import React, { useLayoutEffect, useRef, useState } from 'react';
import type { DocDirection, SpellLanguage } from '../types/ktav';
import { normalizePersonalWord, SPELL_LANG_SHORT } from '../services/spellService';

export interface ContextMenuState {
  x: number;
  y: number;
  spellWord: string | null;
  spellClean: string | null;
  spellLang: SpellLanguage | null;
  spellOccKey: string | null;
  spellSuggestions: string[];
  inTable: boolean;
  selectedText: string;
}

interface ContextMenuProps {
  menu: ContextMenuState;
  onClose: () => void;
  onReplaceSuggestion: (occKey: string | null, original: string, suggestion: string) => void;
  onAddCustomWord: (word: string) => void;
  onIgnoreOnce: (occKey: string, cleanWord: string) => void;
  onIgnoreInDoc: (word: string) => void;
  onExec: (cmd: 'cut' | 'copy') => void;
  onPastePlainText: () => Promise<void>;
  onSetParagraphDir: (dir: DocDirection) => void;
  onAddComment: () => void;
  onTableAction: (action: 'addRow' | 'addCol' | 'delRow') => void;
  onSearchKitvei: (query: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  onClose,
  onReplaceSuggestion,
  onAddCustomWord,
  onIgnoreOnce,
  onIgnoreInDoc,
  onExec,
  onPastePlainText,
  onSetParagraphDir,
  onAddComment,
  onTableAction,
  onSearchKitvei,
}) => {
  const t = useUiText();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: menu.x, top: menu.y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const left = Math.max(margin, Math.min(menu.x, window.innerWidth - rect.width - margin));
    const top = Math.max(margin, Math.min(menu.y, window.innerHeight - rect.height - margin));
    setPos({ left, top });
  }, [menu.x, menu.y, menu.spellSuggestions.length, menu.inTable]);

  return (
  <div
    ref={menuRef}
    onMouseDown={(e) => e.stopPropagation()}
    style={{ left: pos.left, top: pos.top }}
    className="ktav-no-print fixed z-[200] w-52 max-h-[calc(100vh-16px)] overflow-y-auto bg-surface border border-line rounded-md shadow-lg py-1 text-[12px]"
  >
    {menu.spellWord && (
      <>
        <div className="px-3 py-1 flex items-center justify-between gap-2 text-[11px] text-muted">
          <span>{t(menu.spellLang ? SPELL_LANG_SHORT[menu.spellLang] : 'Spelling')}</span>
          <span
            dir={menu.spellLang === 'en' ? 'ltr' : 'rtl'}
            className="truncate max-w-28 text-ink/80"
          >
            {menu.spellWord}
          </span>
        </div>
        {menu.spellSuggestions.length > 0 ? (
          menu.spellSuggestions.map((sug) => (
            <button
              key={sug}
              type="button"
              dir={menu.spellLang === 'en' ? 'ltr' : 'rtl'}
              onClick={() => {
                onReplaceSuggestion(menu.spellOccKey, menu.spellWord!, sug);
                onClose();
              }}
              className={`w-full px-3 py-1.5 font-semibold text-accent hover:bg-surface-subtle ${
                menu.spellLang === 'en' ? 'text-left' : 'text-right'
              }`}
            >
              {sug}
            </button>
          ))
        ) : (
          <div className="px-3 py-1 text-[11px] text-muted italic">{t("No suggestions")}</div>
        )}
        <div className="my-1 border-t border-line" />
        <button
          type="button"
          onClick={() => {
            onAddCustomWord(menu.spellClean || menu.spellWord!);
            onClose();
          }}
          className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
        >
          {t("Add to Personal Dictionary")}
        </button>
        {menu.spellOccKey && (
          <button
            type="button"
            onClick={() => {
              onIgnoreOnce(
                menu.spellOccKey!,
                menu.spellClean || normalizePersonalWord(menu.spellWord!)
              );
              onClose();
            }}
            className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
          >
            {t("Ignore Once")}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onIgnoreInDoc(menu.spellClean || menu.spellWord!);
            onClose();
          }}
          className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
        >
          {t("Ignore Throughout Document")}
        </button>
        <div className="my-1 border-t border-line" />
      </>
    )}
    <button
      type="button"
      onClick={() => {
        onExec('cut');
        onClose();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Cut")}
    </button>
    <button
      type="button"
      onClick={() => {
        onExec('copy');
        onClose();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Copy")}
    </button>
    {menu.selectedText.trim().length >= 2 && (
      <button
        type="button"
        onClick={() => {
          onSearchKitvei(menu.selectedText);
          onClose();
        }}
        className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
      >
        {t("Search Selection in Kitvei Hakodesh")}
      </button>
    )}
    <button
      type="button"
      onClick={() => {
        onClose();
        void onPastePlainText();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Paste Plain Text")}
    </button>
    <div className="my-1 border-t border-line" />
    <button
      type="button"
      onClick={() => {
        onSetParagraphDir('rtl');
        onClose();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Paragraph RTL (Hebrew)")}
    </button>
    <button
      type="button"
      onClick={() => {
        onSetParagraphDir('ltr');
        onClose();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Paragraph LTR (English)")}
    </button>
    <button
      type="button"
      onClick={() => {
        onAddComment();
        onClose();
      }}
      className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
    >
      {t("Add Comment…")}
    </button>
    {menu.inTable && (
      <>
        <div className="my-1 border-t border-line" />
        <button
          type="button"
          onClick={() => {
            onTableAction('addRow');
            onClose();
          }}
          className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
        >
          {t("Insert Row Below")}
        </button>
        <button
          type="button"
          onClick={() => {
            onTableAction('addCol');
            onClose();
          }}
          className="w-full px-3 py-1.5 text-start text-ink hover:bg-surface-subtle"
        >
          {t("Insert Column")}
        </button>
        <button
          type="button"
          onClick={() => {
            onTableAction('delRow');
            onClose();
          }}
          className="w-full px-3 py-1.5 text-start text-danger hover:bg-danger-soft"
        >
          {t("Delete Row")}
        </button>
      </>
    )}
  </div>
  );
};
