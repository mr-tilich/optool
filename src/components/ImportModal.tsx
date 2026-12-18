import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrencyExact, formatNumber } from '../lib/format';
import type { ImportRecord, ImportResponse, StorageInfo } from '../types/sales';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [sheetName, setSheetName] = useState('All Disti');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [history, setHistory] = useState<ImportRecord[]>([]);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const loadStorageAndHistory = () => {
    api
      .getImports()
      .then((res) => setHistory(res.items))
      .catch(() => {});
    api
      .getStorage()
      .then((s) => {
        setStorage(s);
        if (s.last_sheet_name) {
          setSheetName(s.last_sheet_name);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfoBanner(null);
    setResult(null);
    setFile(null);
    loadStorageAndHistory();
  }, [open]);

  if (!open) return null;

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.xlsx') && !f.name.toLowerCase().endsWith('.xlsm')) {
      setError('Please select a valid Excel workbook (.xlsx).');
      return;
    }
    setError(null);
    setInfoBanner(null);
    setResult(null);
    setFile(f);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setInfoBanner(null);
    try {
      const res = await api.importExcel(file, mode, sheetName.trim() || 'All Disti');
      setResult(res);
      setFile(null);
      loadStorageAndHistory();
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenFolder = async () => {
    setError(null);
    try {
      await api.openDataFolder();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open data folder.');
    }
  };

  const handleRestoreFile = async (dbFile: File | undefined) => {
    if (!dbFile) return;
    setRestoring(true);
    setError(null);
    setInfoBanner(null);
    setResult(null);
    try {
      const res = await api.restoreDb(dbFile);
      setStorage(res.storage);
      setInfoBanner(
        `Restored local database: ${formatNumber(res.storage.sales_count)} sales rows & ${formatNumber(res.storage.tam_count)} Weekly TAM entries.`,
      );
      loadStorageAndHistory();
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Database restore failed.');
    } finally {
      setRestoring(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Load Weekly Excel &amp; Local SQLite Data
              </h2>
              <p className="text-xs text-slate-500">
                Smart auto-add prevents duplicate rows — both Sales &amp; Weekly TAM stay saved locally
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

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Import mode selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('merge')}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                mode === 'merge'
                  ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                  Smart Auto-Add (No Duplicates)
                </span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                  Default
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Automatically adds only new rows and skips already-imported rows — safe for both weekly and cumulative files.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('replace')}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                mode === 'replace'
                  ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Replace Sales Snapshot</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Reset Sales
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Replaces all sales rows with this file only. Your Weekly TAM inputs stay untouched.
              </p>
            </button>
          </div>

          {/* Drag and drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition cursor-pointer ${
              dragging
                ? 'border-blue-500 bg-blue-50/60'
                : file
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xlsm"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <div
              className={`mb-2 flex h-10 w-10 items-center justify-center rounded-full ${
                file ? 'bg-emerald-100 text-emerald-600' : 'bg-white text-slate-500 shadow-xs'
              }`}
            >
              {file ? <FileSpreadsheet className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
            </div>
            {file ? (
              <>
                <p className="text-sm font-semibold text-slate-900">{file.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB — Ready for{' '}
                  {mode === 'merge' ? 'Smart Auto-Add (No Duplicates)' : 'Replace Sales Snapshot'}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-700">
                  Drop your weekly <span className="font-semibold text-slate-900">.xlsx</span> file here, or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {storage?.last_file_name
                    ? `Remembered last file: ${storage.last_file_name} (${storage.last_sheet_name})`
                    : 'Reads Dealer Name 1, Model Name 2, Category, Quantity, Revenue & Chipset'}
                </p>
              </>
            )}
          </div>

          {/* Sheet override + import buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <label htmlFor="sheet-name-input" className="text-xs font-medium text-slate-600">
                Source Sheet Name
              </label>
              <input
                id="sheet-name-input"
                type="text"
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!file || uploading}
                onClick={handleUpload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Import Data
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {infoBanner && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800 font-medium">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{infoBanner}</span>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {result.added_count > 0
                  ? `Added ${formatNumber(result.added_count)} new rows from "${result.import.filename}"`
                  : `No new rows — all ${formatNumber(result.duplicate_count)} rows in "${result.import.filename}" were already imported`}
              </div>
              <p className="text-emerald-700 tabular-nums">
                Duplicates skipped: <strong>{formatNumber(result.duplicate_count)}</strong> · Total rows in local DB:{' '}
                <strong>{formatNumber(result.total_db_rows)}</strong>
                {result.added_count > 0 && (
                  <>
                    {' '}
                    · Added Qty: {formatNumber(result.import.total_qty)} · Added Revenue:{' '}
                    {formatCurrencyExact(result.import.total_revenue)}
                  </>
                )}
              </p>
            </div>
          )}

          {/* Local SQLite Storage Manager */}
          {storage && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-800">
                    Local SQLite Database (Sales + Weekly TAM)
                  </span>
                </div>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  {formatNumber(storage.sales_count)} sales · {formatNumber(storage.tam_count)} TAM ·{' '}
                  {formatBytes(storage.db_size_bytes)}
                </span>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] text-slate-700 break-all select-text">
                {storage.db_path}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleOpenFolder}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
                  Open DB Folder
                </button>

                <a
                  href={api.backupDbUrl()}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  Backup DB (.db)
                </a>

                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".db,.sqlite,.sqlite3"
                  className="hidden"
                  onChange={(e) => handleRestoreFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition cursor-pointer"
                >
                  {restoring ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5 text-blue-600" />
                  )}
                  Restore DB
                </button>
              </div>
            </div>
          )}

          {/* Import History */}
          {history.length > 0 && (
            <div className="border-t border-slate-100 pt-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <History className="h-3.5 w-3.5" />
                Recent Imports
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {history.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{item.filename}</p>
                      <p className="text-slate-400">
                        {item.weeks_covered || item.sheet_name} · {item.imported_at}
                      </p>
                    </div>
                    <div className="ml-3 shrink-0 text-right tabular-nums space-x-1.5">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.mode === 'merge'
                            ? 'bg-emerald-100 text-emerald-700'
                            : item.mode === 'replace'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {item.mode === 'merge' ? 'auto-add' : item.mode}
                      </span>
                      <span className="font-semibold text-slate-700">
                        +{formatNumber(item.row_count)}
                      </span>
                      {(item.duplicate_count ?? 0) > 0 && (
                        <span className="text-slate-400">
                          ({formatNumber(item.duplicate_count ?? 0)} dupes skipped)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
