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
  const cancelRenameRef = useRef(false);

  return (
    <div className="ktav-no-print h-8.5 bg-surface-subtle border-b border-line px-2 flex items-center gap-1 overflow-x-auto select-none shrink-0">
      {documents.map((d) => {
        const isActive = d.id === activeDocId;
        const isRenaming = renamingDocId === d.id;
        return (
          <div
            key={d.id}
            onClick={() => onSelectTab(d.id)}
            onDoubleClick={() => {
              cancelRenameRef.current = false;
              setRenamingDocId(d.id);
              setRenameDraft(d.title);
            }}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onCloseTab(d.id);
              }
            }}
            title={`${d.title}${d.dirty ? ' ' + t('(unsaved)') : ''} — ${t('double-click to rename')}`}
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
                  if (!cancelRenameRef.current) {
                    const clean = renameDraft.trim() || 'Untitled Document';
                    onRenameTab(d.id, clean);
                  }
                  cancelRenameRef.current = false;
                  setRenamingDocId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    cancelRenameRef.current = false;
                    (e.target as HTMLInputElement).blur();
                  }
                  if (e.key === 'Escape') {
                    cancelRenameRef.current = true;
                    setRenamingDocId(null);
                  }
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
              aria-label={`Close ${d.title}`}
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
