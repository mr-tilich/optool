import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrencyExact, formatNumber } from '../lib/format';
import type { ImportRecord } from '../types/sales';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [sheetName, setSheetName] = useState('All Disti');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    import: ImportRecord;
    warnings: string[];
    total_db_rows: number;
  } | null>(null);
  const [history, setHistory] = useState<ImportRecord[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setResult(null);
    setFile(null);
    api
      .getImports()
      .then((res) => setHistory(res.items))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.xlsx') && !f.name.toLowerCase().endsWith('.xlsm')) {
      setError('Please select a valid Excel workbook (.xlsx).');
      return;
    }
    setError(null);
    setResult(null);
    setFile(f);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.importExcel(file, mode, sheetName.trim() || 'All Disti');
      setResult(res);
      setFile(null);
      api
        .getImports()
        .then((h) => setHistory(h.items))
        .catch(() => {});
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Import Weekly Excel Update</h2>
              <p className="text-xs text-slate-500">
                Parses the <span className="font-medium text-slate-700">All Disti</span> sheet into your local SQLite database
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

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Import mode selector */}
          <div className="grid grid-cols-2 gap-3">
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
                <span className="text-xs font-semibold text-slate-900">Replace Snapshot</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                  Default
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Best for cumulative YTD workbooks where each week contains all rows to date.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('append')}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                mode === 'append'
                  ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Append New Rows</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Delta
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Adds this file&apos;s rows on top of existing weeks without clearing history.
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
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition cursor-pointer ${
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
              className={`mb-2.5 flex h-11 w-11 items-center justify-center rounded-full ${
                file ? 'bg-emerald-100 text-emerald-600' : 'bg-white text-slate-500 shadow-xs'
              }`}
            >
              {file ? <FileSpreadsheet className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
            </div>
            {file ? (
              <>
                <p className="text-sm font-semibold text-slate-900">{file.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB — Ready to import ({mode})
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-700">
                  Drop your weekly <span className="font-semibold text-slate-900">.xlsx</span> file here, or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Reads normalized Dealer Name 1, Model Name 2, Category, Quantity, Revenue &amp; Chipset
                </p>
              </>
            )}
          </div>

          {/* Sheet override */}
          <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3.5 py-2.5">
            <label htmlFor="sheet-name-input" className="text-xs font-medium text-slate-600">
              Source Sheet Name
            </label>
            <input
              id="sheet-name-input"
              type="text"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              className="w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Imported {formatNumber(result.import.row_count)} rows from &ldquo;{result.import.filename}&rdquo;
              </div>
              <p className="text-emerald-700 tabular-nums">
                Weeks: {result.import.weeks_covered || '—'} · Units: {formatNumber(result.import.total_qty)} · Revenue: {formatCurrencyExact(result.import.total_revenue)} · Total DB rows: {formatNumber(result.total_db_rows)}
              </p>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!file || uploading}
              onClick={handleUpload}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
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

          {/* Import History */}
          {history.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <History className="h-3.5 w-3.5" />
                Recent Imports
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {history.slice(0, 6).map((item) => (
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
                    <div className="ml-3 shrink-0 text-right tabular-nums">
                      <span
                        className={`mr-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.mode === 'replace'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {item.mode}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {formatNumber(item.row_count)} rows
                      </span>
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
