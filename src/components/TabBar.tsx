import { useUiText } from '../services/uiLanguage';
import React, { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { KtavDocument } from '../types/ktav';

interface TabBarProps {
  documents: KtavDocument[];
  activeDocId: string;
  onSelectTab: (id: string) => void;
  onRenameTab: (id: string, newTitle: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  documents,
  activeDocId,
  onSelectTab,
  onRenameTab,
  onCloseTab,
  onNewTab,
}) => {
  const t = useUiText();
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const startRename = (doc: KtavDocument) => {
    setRenamingDocId(doc.id);
    setRenameDraft(doc.title);
  };

  const finishRename = (doc: KtavDocument, save: boolean, returnFocus = false) => {
    if (save && renameDraft.trim()) onRenameTab(doc.id, renameDraft.trim());
    setRenamingDocId(null);
    if (returnFocus) requestAnimationFrame(() => buttons.current.get(doc.id)?.focus());
  };

  return (
    <div role="group" aria-label={t("Document tabs")} className="ktav-no-print h-8.5 bg-surface-subtle border-b border-line px-2 flex items-center gap-1 overflow-x-auto select-none shrink-0">
      {documents.map((d) => {
        const isActive = d.id === activeDocId;
        const isRenaming = renamingDocId === d.id;
        return (
          <div
            key={d.id}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onCloseTab(d.id);
              }
            }}
            title={`${d.title}${d.dirty ? ' ' + t('(unsaved)') : ''} — ${t('Double-click or press F2 to rename')}`}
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
                aria-label={t('Document title')}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={() => finishRename(d, true)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  finishRename(d, e.key === 'Enter', true);
                }}
                className="w-32 bg-surface-subtle px-1 rounded text-[12px] text-ink outline-none border border-accent"
              />
            ) : (
              <button
                type="button"
                ref={(button) => {
                  if (button) buttons.current.set(d.id, button);
                  else buttons.current.delete(d.id);
                }}
                aria-pressed={isActive}
                aria-keyshortcuts="F2"
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectTab(d.id)}
                onDoubleClick={() => startRename(d)}
                onKeyDown={(e) => {
                  if (e.key === 'F2') {
                    e.preventDefault();
                    startRename(d);
                    return;
                  }
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                  e.preventDefault();
                  const index = documents.findIndex((doc) => doc.id === d.id);
                  const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
                  const step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
                  const nextIndex = e.key === 'Home' ? 0 : e.key === 'End' ? documents.length - 1
                    : (index + step + documents.length) % documents.length;
                  const next = documents[nextIndex];
                  onSelectTab(next.id);
                  buttons.current.get(next.id)?.focus();
                }}
                className="min-w-0 truncate rounded-sm text-start focus-visible:outline-2 focus-visible:outline-accent"
              >
                <bdi>{d.title}</bdi>
              </button>
            )}
            {d.dirty && !isRenaming && (
              <span className="text-[10px] text-accent shrink-0" aria-label={t("Unsaved")}>
                *
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(d.id);
              }}
              className="w-4 h-4 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle opacity-60 group-hover:opacity-100 shrink-0"
              aria-label={t('Close {detail}').replace('{detail}', () => d.title)}
              tabIndex={isActive ? 0 : -1}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNewTab}
        className="w-6 h-6 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface shrink-0 ms-0.5"
        title={t("New Document Tab (Ctrl+N)")}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
