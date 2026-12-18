import { useUiText } from '../services/uiLanguage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Loader2, RefreshCw, X } from 'lucide-react';
import { KtavHost } from '../services/hostAdapter';
import type { DocDirection, UiLanguage } from '../types/ktav';

export const KitveiHakodeshPanel: React.FC<{
  open: boolean;
  onClose: () => void;
  searchQuery?: string;
  uiLanguage: UiLanguage;
  uiDirection: DocDirection;
  onInsertQuotation: (text: string, source: string) => boolean;
}> = ({ open, onClose, searchQuery = '', uiLanguage, uiDirection, onInsertQuotation }) => {
  const t = useUiText();
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quotation, setQuotation] = useState<{ text: string; source: string } | null>(null);
  const [insertError, setInsertError] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [readyUrl, setReadyUrl] = useState('');

  const connect = useCallback(async () => {
    if (!baseUrl) setLoading(true);
    setError('');
    try {
      const serviceUrl = await KtavHost.openKitveiHakodesh();
      setBaseUrl(new URL(serviceUrl).href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kitvei Hakodesh could not be started.');
      setReadyUrl('');
      setBaseUrl(null);
    } finally {
      setLoading(false);
    }
  }, [baseUrl]);

  useEffect(() => {
    if (open) void connect();
    else setQuotation(null);
  }, [open, connect]);

  const url = useMemo(() => {
    if (!baseUrl) return null;
    const embeddedUrl = new URL(baseUrl);
    embeddedUrl.searchParams.set('ktavOrigin', window.location.protocol === 'file:' ? 'null' : window.location.origin);
    embeddedUrl.searchParams.set('ktavLanguage', uiLanguage);
    embeddedUrl.searchParams.set('ktavDirection', uiDirection);
    return embeddedUrl.href;
  }, [baseUrl, uiLanguage, uiDirection]);

  const sendSearch = useCallback(() => {
    const query = searchQuery.trim();
    if (!url || query.length < 2) return;
    iframeRef.current?.contentWindow?.postMessage({ type: 'ktav:search', query }, new URL(url).origin);
  }, [searchQuery, url]);

  useEffect(() => {
    if (open && url && readyUrl === url) sendSearch();
  }, [open, url, readyUrl, sendSearch]);

  useEffect(() => {
    if (!url) return;
    const origin = new URL(url).origin;
    const receiveQuotation = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (data?.type === 'ktav:ready') {
        setReadyUrl(url);
        return;
      }
      if (!open) return;
      if (data?.type !== 'ktav:quotation' || typeof data.text !== 'string' || typeof data.source !== 'string') return;
      if (!data.text.trim() || data.text.length > 20000 || data.source.length > 1000) return;
      setInsertError(false);
      setQuotation({ text: data.text.trim(), source: data.source.trim() });
    };
    window.addEventListener('message', receiveQuotation);
    return () => window.removeEventListener('message', receiveQuotation);
  }, [url, open]);

  if (!open && !url) return null;
  return (
    <aside
      style={{ display: open ? undefined : 'none' }}
      aria-label={t('Kitvei Hakodesh Library')}
      className="ktav-no-print flex w-[46%] min-w-80 max-w-2xl shrink-0 flex-col overflow-hidden border-s border-line bg-surface max-[680px]:h-[52%] max-[680px]:w-full max-[680px]:min-w-0 max-[680px]:max-w-none max-[680px]:border-s-0 max-[680px]:border-t"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        if (quotation) setQuotation(null);
        else onClose();
      }}
    >
      <div className="h-12 shrink-0 border-b border-line bg-surface flex items-center px-3 gap-2">
        <BookOpen className="w-4 h-4 text-accent" />
        <div className="text-[13px] font-semibold text-ink">{t("Kitvei Hakodesh")}</div>
        <div className="flex-1" />
        {error && (
          <button
            type="button"
            onClick={() => void connect()}
            disabled={loading}
            className="h-8 px-3 rounded border border-line text-[12px] text-ink hover:bg-surface-subtle disabled:opacity-50 inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t("Retry")}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 inline-flex items-center justify-center rounded text-muted hover:text-ink hover:bg-surface-subtle"
          aria-label={t("Close Kitvei Hakodesh")}
          title={t("Close")}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted">
          <Loader2 className="w-7 h-7 animate-spin text-accent" />
          <div className="text-sm">{t("Starting the local seforim library…")}</div>
          <div className="text-xs">{t("The library starts only when you open it. It may take a little longer the first time.")}</div>
        </div>
      )}

      {!loading && error && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <BookOpen className="w-8 h-8 text-muted" />
          <div className="text-sm font-semibold text-ink">{t("Kitvei Hakodesh is unavailable")}</div>
          <div className="max-w-xl text-xs text-muted">{t(error)}</div>
          <div className="text-xs text-muted">{t("You can keep editing while you retry.")}</div>
        </div>
      )}

      {quotation && (
        <section aria-label={t('Review Quotation')} className="shrink-0 border-b border-line bg-surface-subtle p-4">
          <h2 className="mb-2 font-semibold">{t('Review Quotation')}</h2>
          <p dir="auto" className="max-h-[25vh] overflow-auto whitespace-pre-wrap text-sm">{quotation.text}</p>
          {quotation.source && <p dir="auto" className="mt-2 text-sm text-muted">{quotation.source}</p>}
          {insertError && <p role="alert" className="mt-2 text-sm text-danger">{t('The original document is unavailable or read-only.')}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (onInsertQuotation(quotation.text, quotation.source)) setQuotation(null);
                else setInsertError(true);
              }}
              className="rounded bg-accent px-3 py-1.5 text-sm text-white"
            >
              {t('Insert Quotation')}
            </button>
            <button
              type="button"
              onClick={() => setQuotation(null)}
              className="rounded border border-line px-3 py-1.5 text-sm"
            >
              {t('Cancel')}
            </button>
          </div>
        </section>
      )}

      {!loading && url && (
        <iframe
          ref={iframeRef}
          title={t("Kitvei Hakodesh Library")}
          key={url}
          src={url}
          className="min-h-0 flex-1 w-full border-0 bg-white"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox"
          allow="clipboard-read; clipboard-write"
        />
      )}
    </aside>
  );
};
