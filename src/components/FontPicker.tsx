import { useUiText } from '../services/uiLanguage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  findFontByCss,
  FONT_CATEGORY_LABELS,
  FONT_CATEGORY_ORDER,
  FONT_COLLECTION,
} from '../services/fonts';
import type { FontDefinition } from '../types/ktav';

export interface FontPickerProps {
  value: string;
  onChange: (cssStack: string) => void;
  compact?: boolean;
}

/**
 * Compact searchable font selector with grouped categories and live native previews.
 * Designed to sit calmly inside Ktav's minimal top bar without expanding toolbar clutter.
 */
export const FontPicker: React.FC<FontPickerProps> = ({ value, onChange, compact = true }) => {
  const t = useUiText();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const activeFont = useMemo(() => findFontByCss(value) || FONT_COLLECTION[0], [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FONT_COLLECTION;
    return FONT_COLLECTION.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        (f.hebrewLabel && f.hebrewLabel.includes(q)) ||
        FONT_CATEGORY_LABELS[f.category].toLowerCase().includes(q)
    );
  }, [query]);

  const grouped = useMemo(() => {
    return FONT_CATEGORY_ORDER.map((cat) => ({
      category: cat,
      label: FONT_CATEGORY_LABELS[cat],
      items: filtered.filter((f) => f.category === cat),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  useEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    setHighlightIdx(0);

    const updatePosition = () => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.max(288, compact ? 288 : rect.width);
      const margin = 8;
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
      const estimatedHeight = 384;
      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const top =
        spaceBelow >= 200 || spaceBelow >= rect.top
          ? rect.bottom + 4
          : Math.max(margin, rect.top - estimatedHeight - 4);
      setMenuPos({ top, left, width });
    };

    updatePosition();
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, compact]);

  const selectFont = (font: FontDefinition) => {
    // Restore editor selection if the search input stole focus
    if (savedRangeRef.current) {
      try {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRangeRef.current);
        }
      } catch {
        // Ignore stale range
      }
      savedRangeRef.current = null;
    }
    onChange(font.cssStack);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onMouseDown={(e) => {
          // Preserve current editor selection before popover steals focus
          const sel = window.getSelection();
          if (sel && sel.rangeCount) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          }
          e.preventDefault();
        }}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`Font: ${activeFont.label} (${activeFont.bundled ? 'Bundled offline' : 'System font'})`}
        className={`flex items-center justify-between gap-1.5 rounded text-ink border transition-colors whitespace-nowrap ${
          compact
            ? 'h-7 w-34 px-2 text-[12px] bg-transparent hover:bg-surface-subtle border-transparent focus:border-line'
            : 'h-8 w-full px-2.5 text-[12.5px] bg-surface-subtle border-line'
        }`}
      >
        <span className="truncate text-start">{activeFont.label}</span>
        <ChevronDown className="w-3 h-3 text-muted shrink-0" />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={t("Select font family")}
            style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
            className="fixed bg-surface border border-line rounded-md shadow-xl z-[200] overflow-hidden flex flex-col max-h-96"
          >
          <div className="p-2 border-b border-line bg-surface shrink-0">
            <div className="flex items-center gap-1.5 h-7 px-2 bg-surface-subtle border border-line rounded focus-within:border-accent">
              <Search className="w-3.5 h-3.5 shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                    setQuery('');
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightIdx((i) => Math.min(filtered.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && filtered[highlightIdx]) {
                    e.preventDefault();
                    selectFont(filtered[highlightIdx]);
                  }
                }}
                placeholder={t("Search Hebrew or English fonts…")}
                dir="auto"
                className="flex-1 min-w-0 h-full text-[12px] text-ink bg-transparent outline-none"
              />
            </div>
          </div>

          <div className="overflow-y-auto py-1 flex-1">
            {grouped.length === 0 ? (
              <div className="px-3 py-4 text-[12px] text-muted text-center">
                No fonts match “{query}”
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.category} className="pb-1">
                  <div className="px-3 pt-2 pb-1 text-[10.5px] font-semibold text-muted tracking-wide">
                    {group.label}
                  </div>
                  {group.items.map((font) => {
                    const flatIdx = filtered.indexOf(font);
                    const isSelected = font.id === activeFont.id;
                    const isHighlighted = flatIdx === highlightIdx;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightIdx(flatIdx)}
                        onClick={() => selectFont(font)}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-start transition-colors ${
                          isHighlighted
                            ? 'bg-accent-soft text-ink'
                            : isSelected
                              ? 'bg-surface-subtle text-ink'
                              : 'text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span className="w-3.5 shrink-0 text-accent flex items-center justify-center">
                            {isSelected && <Check className="w-3 h-3" />}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[12.5px] truncate leading-tight">
                              {font.label}
                            </div>
                            {!font.bundled && (
                              <div className="text-[10px] text-muted leading-tight">
                                {t("System fallback")}
                              </div>
                            )}
                          </div>
                        </div>
                        <span
                          dir={font.sampleDir}
                          style={{ fontFamily: font.cssStack }}
                          className="text-[13.5px] text-muted shrink-0 leading-none"
                        >
                          {font.sample}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
