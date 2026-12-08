import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Rocket,
  X,
} from 'lucide-react';
import { api, type UpdateDownloadStatus } from '../lib/api';

export interface UpdateCheckInfo {
  current_version: string;
  latest_version: string;
  tag_name?: string;
  update_available: boolean;
  release_notes: string;
  published_at?: string;
  download_url: string;
  asset_name: string;
  asset_size: number;
  release_url: string;
}

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  initialInfo: UpdateCheckInfo | null;
  onInfoUpdated: (info: UpdateCheckInfo) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export function UpdateModal({
  open,
  onClose,
  initialInfo,
  onInfoUpdated,
}: UpdateModalProps) {
  const [info, setInfo] = useState<UpdateCheckInfo | null>(initialInfo);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dlStatus, setDlStatus] = useState<UpdateDownloadStatus | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setInfo(initialInfo);
  }, [initialInfo]);

  const runCheck = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await api.checkUpdate();
      setInfo(res);
      onInfoUpdated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check for updates.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (!info) {
      runCheck();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Poll download progress while downloading
  useEffect(() => {
    if (!open || dlStatus?.status !== 'downloading') return;
    const timer = setInterval(async () => {
      try {
        const s = await api.getUpdateStatus();
        setDlStatus(s);
        if (s.status === 'error') {
          setError(s.error || 'Download failed.');
        }
      } catch {
        // ignore transient poll error
      }
    }, 350);
    return () => clearInterval(timer);
  }, [open, dlStatus?.status]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!info?.download_url) return;
    setError(null);
    try {
      const s = await api.startUpdateDownload(info.download_url, info.asset_name);
      setDlStatus(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start download.');
    }
  };

  const handleInstall = async () => {
    setInstalling(true);
    setError(null);
    try {
      await api.installUpdate();
      // Close the Tauri desktop app cleanly so the NSIS installer has zero locked files
      if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
        setTimeout(() => {
          invoke('exit_app').catch(() => {});
        }, 400);
      }
    } catch (err) {
      setInstalling(false);
      setError(err instanceof Error ? err.message : 'Failed to launch installer.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Rocket className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Software Update</h2>
              <p className="text-[11px] text-slate-500">
                Installed version: <strong className="text-slate-700">v{info?.current_version ?? '0.0.1'}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {checking ? (
            <div className="flex items-center justify-center gap-2 py-8 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Checking GitHub Releases for updates...</span>
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : info?.update_available ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-900">
                    New Version Available: v{info.latest_version}
                  </span>
                  {info.asset_size > 0 && (
                    <span className="text-[11px] text-blue-700 tabular-nums">
                      {formatBytes(info.asset_size)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-blue-700">
                  Your local sales database stays untouched across updates.
                </p>
              </div>

              {info.release_notes && (
                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-700 whitespace-pre-wrap">
                  {info.release_notes}
                </div>
              )}

              {dlStatus?.status === 'downloading' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 tabular-nums">
                    <span>Downloading {dlStatus.asset_name}...</span>
                    <span>
                      {dlStatus.percent}% ({formatBytes(dlStatus.downloaded_bytes)}
                      {dlStatus.total_bytes > 0 ? ` / ${formatBytes(dlStatus.total_bytes)}` : ''})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${Math.max(dlStatus.percent, 4)}%` }}
                    />
                  </div>
                </div>
              )}

              {dlStatus?.status === 'ready' && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-800 font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Installer downloaded and ready. Click Install &amp; Restart to upgrade.</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-4 text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <p className="font-semibold">You&apos;re up to date!</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">
                  ASUS OP System v{info?.current_version ?? '0.0.1'} is the latest version.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={checking || dlStatus?.status === 'downloading'}
              onClick={runCheck}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Check Again
            </button>

            <div className="flex items-center gap-2">
              {info?.release_url && (
                <a
                  href={info.release_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
                  title="Open GitHub Releases page"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              {info?.update_available && dlStatus?.status === 'ready' ? (
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleInstall}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {installing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Launching...
                    </>
                  ) : (
                    <>
                      <Rocket className="h-3.5 w-3.5" />
                      Install &amp; Restart
                    </>
                  )}
                </button>
              ) : info?.update_available ? (
                <button
                  type="button"
                  disabled={dlStatus?.status === 'downloading'}
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {dlStatus?.status === 'downloading' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Downloading...
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      Download Update
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
