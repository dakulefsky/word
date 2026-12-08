import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Loader2, RefreshCw, X } from 'lucide-react';
import { KtavHost } from '../services/hostAdapter';

export const KitveiHakodeshDialog: React.FC<{ onClose: () => void; searchQuery?: string }> = ({ onClose, searchQuery = '' }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameLoadedRef = useRef(false);

  const connect = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const nextUrl = await KtavHost.openKitveiHakodesh();
      setUrl(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kitvei Hakodesh could not be started.');
      setUrl(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void connect();
  }, [connect]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sendSearch = useCallback(() => {
    const query = searchQuery.trim();
    if (!query || query.length < 2) return;
    iframeRef.current?.contentWindow?.postMessage({ type: 'ktav:search', query }, '*');
  }, [searchQuery]);

  useEffect(() => {
    if (frameLoadedRef.current) sendSearch();
  }, [sendSearch]);

  return (
    <div className="ktav-no-print fixed inset-0 z-[90] bg-surface flex flex-col">
      <div className="h-12 shrink-0 border-b border-line bg-surface flex items-center px-4 gap-3">
        <BookOpen className="w-4 h-4 text-accent" />
        <div className="text-[13px] font-semibold text-ink">כתבי הקודש · Kitvei Hakodesh</div>
        <div className="flex-1" />
        {error && (
          <button
            type="button"
            onClick={() => void connect()}
            disabled={loading}
            className="h-8 px-3 rounded border border-line text-[12px] text-ink hover:bg-surface-subtle disabled:opacity-50 inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle"
          aria-label="Close Kitvei Hakodesh"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted">
          <Loader2 className="w-7 h-7 animate-spin text-accent" />
          <div className="text-sm">Starting the local seforim library…</div>
          <div className="text-xs">The library starts only when you open it. It may take a little longer the first time.</div>
        </div>
      )}

      {!loading && error && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <BookOpen className="w-8 h-8 text-muted" />
          <div className="text-sm font-semibold text-ink">Kitvei Hakodesh is unavailable</div>
          <div className="max-w-xl text-xs text-muted">{error}</div>
          <div className="text-xs text-muted">The Ktav editor remains available; the library runs as a separate local service.</div>
        </div>
      )}

      {!loading && url && (
        <iframe
          ref={iframeRef}
          title="Kitvei Hakodesh Library"
          onLoad={() => {
            frameLoadedRef.current = true;
            sendSearch();
          }}
          src={url}
          className="flex-1 w-full border-0 bg-white"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox"
          allow="clipboard-read; clipboard-write"
        />
      )}
    </div>
  );
};
