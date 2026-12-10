import { useUiText } from '../services/uiLanguage';
import React, { useCallback, useEffect, useState } from 'react';

type UpdateInfo = {
  supported: boolean;
  available: boolean;
  currentVersion: string;
  latestVersion?: string | null;
  releaseStatus?: 'not-published';
  releaseName?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  reason?: string;
};

type UpdateProgress = { percent: number | null; transferred: number; total: number };

export const UpdateDialog: React.FC<{
  onClose: () => void;
  onOpenGuide: () => void;
  isGuideOpen: boolean;
  onBeforeInstall: () => Promise<void>;
}> = ({ onClose, onOpenGuide, isGuideOpen, onBeforeInstall }) => {
  const t = useUiText();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const check = useCallback(async () => {
    if (!window.ktavElectron) {
      setInfo({
        supported: false,
        available: false,
        currentVersion: 'Browser',
        reason: 'Updates are available from the installed Windows desktop app.',
      });
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await window.ktavElectron.checkForUpdates();
      setInfo(result);
      setDownloaded(false);
      setProgress(null);
      if (result.releaseStatus === 'not-published') {
        setMessage(result.reason || 'No update is available yet. The first stable Ktav release has not been published.');
      } else if (result.supported && !result.available) {
        setMessage('You are running the latest published version of Ktav.');
      }
      if (!result.supported) setMessage(result.reason || 'In-app updates are not available in this build.');
    } catch {
      setError('Could not check for updates. Check your internet connection and try again.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = window.ktavElectron?.onUpdateProgress((next) => setProgress(next));
    void check();
    return () => unsubscribe?.();
  }, [check]);

  const download = async () => {
    if (!window.ktavElectron) return;
    setBusy(true);
    setIsDownloading(true);
    setProgress(null);
    setError('');
    setMessage('Downloading and verifying the update…');
    try {
      await window.ktavElectron.downloadUpdate();
      setDownloaded(true);
      setProgress({ percent: 100, transferred: 0, total: 0 });
      setMessage('Update downloaded and verified. Your documents will be saved before installation.');
    } catch {
      setMessage('');
      setError('The update could not be downloaded or verified. Try again.');
    } finally {
      setBusy(false);
      setIsDownloading(false);
    }
  };

  const install = async () => {
    if (!window.ktavElectron) return;
    setBusy(true);
    setError('');
    setMessage('Saving your open workspace before restarting…');
    try {
      const safety = await window.ktavElectron.checkUpdateInstallSafety();
      if (!safety.canInstall) {
        setMessage('');
        setError(safety.reason || 'Close other Ktav windows before installing.');
        setBusy(false);
        return;
      }
      await onBeforeInstall();
      await window.ktavElectron.installUpdate();
      setMessage('Installer started. Ktav will close and update.');
    } catch {
      setMessage('');
      setError('The update could not be installed. Your documents remain open.');
      setBusy(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '';
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  return (
    <div inert={isGuideOpen} className="ktav-no-print fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="ktav-update-title" className="w-full max-w-md bg-surface border border-line rounded-lg shadow-xl overflow-hidden">
        <div className="h-11 px-4 border-b border-line flex items-center justify-between">
          <h3 id="ktav-update-title" className="text-[13.5px] font-semibold text-ink">{t("Ktav Updates")}</h3>
          <button type="button" onClick={onClose} disabled={busy} className="w-7 h-7 rounded text-muted hover:text-ink disabled:opacity-40" aria-label={t("Close")}>×</button>
        </div>
        <div className="p-4 space-y-3 text-[12.5px] text-ink">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted">{t("Installed version")}</span>
            <strong dir="ltr" className="font-mono">v{info?.currentVersion || window.ktavElectron?.appVersion || '—'}</strong>
          </div>
          {info?.available && (
            <div className="rounded-md border border-accent/30 bg-accent-soft p-3 space-y-1">
              <div className="font-semibold">{t('Update available')} <bdi>({info.latestVersion})</bdi></div>
              <div className="text-muted">{t("The installer is downloaded from the official Ktav GitHub release and verified before it can run.")}</div>
            </div>
          )}
          {info?.releaseNotes && (
            <details className="rounded border border-line p-2">
              <summary className="cursor-pointer font-medium">{t("Release notes")}</summary>
              <pre dir="auto" className="mt-2 whitespace-pre-wrap font-sans text-[11.5px] text-muted max-h-40 overflow-auto">{info.releaseNotes}</pre>
            </details>
          )}
          {progress && busy && (
            <div className="space-y-1">
              <div className="flex justify-between text-muted"><span>{t("Downloading")}</span><span>{progress.percent === null ? formatBytes(progress.transferred) : `${progress.percent}%`}</span></div>
              <div className="h-1.5 rounded bg-surface-subtle overflow-hidden"><div className="h-full bg-accent transition-all" style={{ width: `${progress.percent ?? 0}%` }} /></div>
            </div>
          )}
          {message && <p role="status" className="text-muted">{t(message)}</p>}
          {error && <p role="alert" className="text-danger">{t(error)}</p>}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
            <button type="button" onClick={() => void check()} disabled={busy} className="h-8 px-3 rounded border border-line hover:bg-surface-subtle disabled:opacity-50">{t("Check again")}</button>
            <div className="flex gap-2">
              {isDownloading && (
                <button
                  type="button"
                  onClick={() => void window.ktavElectron?.cancelUpdateDownload()}
                  className="h-8 px-3 rounded border border-line text-danger hover:bg-danger-soft"
                >
                  {t("Cancel download")}
                </button>
              )}
              <button type="button" onClick={onClose} disabled={busy} className="h-8 px-3 rounded border border-line text-muted hover:text-ink disabled:opacity-50">{t("Close")}</button>
              {info?.available && !downloaded && (
                <button type="button" onClick={() => void download()} disabled={busy} className="h-8 px-3 rounded bg-accent text-white hover:bg-accent-hover disabled:opacity-50">{t("Download update")}</button>
              )}
              {downloaded && (
                <button type="button" onClick={() => void install()} disabled={busy} className="h-8 px-3 rounded bg-accent text-white hover:bg-accent-hover disabled:opacity-50">{t("Install & restart")}</button>
              )}
            </div>
          </div>
          <button type="button" onClick={onOpenGuide} disabled={busy}
            className="text-[11px] text-accent hover:underline disabled:opacity-50"
          >
            {t('Help with updates')}
          </button>
          <p className="text-[11px] text-muted">{t("Ktav remains fully usable offline. Updates are optional and only install when you choose.")}</p>
        </div>
      </div>
    </div>
  );
};
