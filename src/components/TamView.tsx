import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatCurrencyExact,
  formatNumber,
  getCategoryBadgeClass,
} from '../lib/format';
import type {
  FilterOptions,
  SalesFilters,
  StorageInfo,
  TamItem,
  TamResponse,
} from '../types/sales';

interface TamViewProps {
  filters: SalesFilters;
  filterOptions: FilterOptions | null;
  storageInfo: StorageInfo | null;
  refreshKey: number;
  onDataChanged: () => void;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

type SortKey =
  | 'week'
  | 'month'
  | 'category'
  | 'tam_qty'
  | 'asus_qty'
  | 'market_share_pct'
  | 'gap'
  | 'asus_revenue';

export function TamView({
  filters,
  filterOptions,
  storageInfo,
  refreshKey,
  onDataChanged,
}: TamViewProps) {
  const [data, setData] = useState<TamResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Add / Upsert form state
  const [week, setWeek] = useState('W01');
  const [month, setMonth] = useState('Jan');
  const [category, setCategory] = useState('ALL');
  const [tamQty, setTamQty] = useState('');
  const [notes, setNotes] = useState('');

  // Inline row edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editMonth, setEditMonth] = useState('');
  const [editTamQty, setEditTamQty] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey>('week');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Default form week/month once filterOptions load
  useEffect(() => {
    if (filterOptions?.weeks?.length && week === 'W01') {
      setWeek(filterOptions.weeks[filterOptions.weeks.length - 1]);
    }
    if (filterOptions?.months?.length && month === 'Jan') {
      setMonth(filterOptions.months[filterOptions.months.length - 1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterOptions?.weeks?.length, filterOptions?.months?.length]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getTam(filters)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load Weekly TAM.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, refreshKey]);

  const categoryChoices = useMemo(() => {
    const base = filterOptions?.categories ?? [];
    return ['ALL', ...base.filter((c) => c.toUpperCase() !== 'ALL')];
  }, [filterOptions]);

  const weekSuggestions = useMemo(() => {
    const existing = filterOptions?.weeks ?? [];
    const set = new Set<string>(existing);
    for (let i = 1; i <= 12; i++) {
      set.add(`W${String(i).padStart(2, '0')}`);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [filterOptions]);

  const sortedItems = useMemo(() => {
    if (!data?.items) return [];
    const copy = [...data.items];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [data, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'week' || key === 'month' || key === 'category' ? 'asc' : 'desc');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = week.trim();
    const qtyNum = Number(tamQty);
    if (!w) {
      setError('Please enter a Week (e.g. W01).');
      return;
    }
    if (!tamQty.trim() || Number.isNaN(qtyNum) || qtyNum < 0) {
      setError('Please enter a valid TAM quantity (0 or greater).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.saveTam({
        week: w,
        month: month.trim(),
        category: category.trim() || 'ALL',
        tam_qty: qtyNum,
        notes: notes.trim(),
      });
      setTamQty('');
      setNotes('');
      showToast(`Saved ${w.toUpperCase()} (${category || 'ALL'}) TAM`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save TAM.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (row: TamItem) => {
    setEditingId(row.id);
    setEditMonth(row.month);
    setEditTamQty(String(row.tam_qty));
    setEditNotes(row.notes);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const saveEdit = async (row: TamItem) => {
    const qtyNum = Number(editTamQty);
    if (Number.isNaN(qtyNum) || qtyNum < 0) {
      setError('TAM quantity must be 0 or greater.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.saveTam({
        week: row.week,
        month: editMonth.trim(),
        category: row.category,
        tam_qty: qtyNum,
        notes: editNotes.trim(),
      });
      setEditingId(null);
      showToast(`Updated ${row.week} (${row.category})`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: TamItem) => {
    setError(null);
    try {
      await api.deleteTam(row.id);
      if (editingId === row.id) setEditingId(null);
      showToast(`Removed ${row.week} (${row.category})`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const SortIndicator = ({ col }: { col: SortKey }) =>
    sortKey === col ? (
      <span className="text-[10px] text-blue-600 leading-none ml-1">
        {sortDir === 'desc' ? '▼' : '▲'}
      </span>
    ) : null;

  const totals = data?.totals;

  return (
    <div className="flex flex-1 flex-col min-h-0 gap-2.5">
      {/* Compact Weekly TAM Input Card */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
          <span className="font-bold text-slate-800 whitespace-nowrap">Input Weekly TAM:</span>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Week:</span>
            <input
              type="text"
              list="tam-week-suggestions"
              value={week}
              onChange={(e) => setWeek(e.target.value)}
              placeholder="W01"
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              required
            />
            <datalist id="tam-week-suggestions">
              {weekSuggestions.map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Month:</span>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-500 focus:outline-none cursor-pointer"
            >
              <option value="">Auto</option>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Category:</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none cursor-pointer"
            >
              {categoryChoices.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? 'ALL (Overall Market)' : c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">TAM Qty:</span>
            <input
              type="number"
              min="0"
              step="any"
              value={tamQty}
              onChange={(e) => setTamQty(e.target.value)}
              placeholder="e.g. 500"
              className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
              required
            />
          </label>

          <label className="flex items-center gap-1.5 flex-1 min-w-[150px]">
            <span className="font-medium text-slate-600">Notes:</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional market note..."
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Save TAM
          </button>
        </div>

        {(error || toast) && (
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            {error && (
              <span className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 font-medium text-rose-700">
                {error}
              </span>
            )}
            {toast && (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                {toast}
              </span>
            )}
          </div>
        )}
      </form>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-bold text-slate-800">
            3. Weekly TAM &amp; Market Share
          </h2>
          {storageInfo && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 select-text"
              title={storageInfo.db_path}
            >
              <Database className="h-3 w-3 text-blue-600 shrink-0" />
              <span className="max-w-[360px] truncate font-mono">{storageInfo.db_path}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => api.openDataFolder().catch(() => {})}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            title="Open local SQLite database folder"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-600" />
            Open DB Folder
          </button>
          <a
            href={api.backupDbUrl()}
            download
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            title="Download backup copy of sales + Weekly TAM SQLite database"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            Backup DB
          </a>
          <button
            type="button"
            onClick={onDataChanged}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid with Sticky Blue TOTAL Row */}
      <div className="flex-1 flex flex-col min-h-0 rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {loading && !data ? (
          <div className="flex flex-1 items-center justify-center text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !data || sortedItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-xs text-slate-500">
            <p className="font-semibold text-slate-800 text-sm">No Weekly TAM entries yet</p>
            <p className="mt-1 max-w-md">
              Use the bar above to input Weekly TAM by Week, Month, and Category (or ALL for overall market).
              Your inputs stay saved even when you import a new weekly Excel file.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-[#f1f5f9] border-b border-slate-200 text-slate-700 select-none">
                  <th
                    onClick={() => toggleSort('week')}
                    className="px-3 py-2 text-left font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Week <SortIndicator col="week" />
                  </th>
                  <th
                    onClick={() => toggleSort('month')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Month <SortIndicator col="month" />
                  </th>
                  <th
                    onClick={() => toggleSort('category')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Category <SortIndicator col="category" />
                  </th>
                  <th
                    onClick={() => toggleSort('tam_qty')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Weekly TAM <SortIndicator col="tam_qty" />
                  </th>
                  <th
                    onClick={() => toggleSort('asus_qty')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    ASUS Qty <SortIndicator col="asus_qty" />
                  </th>
                  <th
                    onClick={() => toggleSort('market_share_pct')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Market Share % <SortIndicator col="market_share_pct" />
                  </th>
                  <th
                    onClick={() => toggleSort('gap')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    Gap (TAM - ASUS) <SortIndicator col="gap" />
                  </th>
                  <th
                    onClick={() => toggleSort('asus_revenue')}
                    className="px-3 py-2 text-center font-semibold border-r border-slate-200/70 cursor-pointer hover:bg-slate-200/60 whitespace-nowrap"
                  >
                    ASUS Revenue <SortIndicator col="asus_revenue" />
                  </th>
                  <th className="px-3 py-2 text-left font-semibold border-r border-slate-200/70 whitespace-nowrap">
                    Notes
                  </th>
                  <th className="px-3 py-2 text-center font-semibold whitespace-nowrap w-24">
                    Actions
                  </th>
                </tr>

                {/* Sticky Light-Blue TOTAL Summary Row */}
                {totals && (
                  <tr className="bg-[#eaf2ff] border-b-2 border-blue-200/90 text-[#1d4ed8] font-bold shadow-2xs">
                    <td className="px-3 py-2 text-left border-r border-blue-100 whitespace-nowrap">
                      TOTAL ({formatNumber(totals.row_count)})
                    </td>
                    <td className="px-3 py-2 text-center border-r border-blue-100">—</td>
                    <td className="px-3 py-2 text-center border-r border-blue-100">—</td>
                    <td className="px-3 py-2 text-center border-r border-blue-100 tabular-nums whitespace-nowrap">
                      {formatNumber(totals.total_tam)}
                    </td>
                    <td className="px-3 py-2 text-center border-r border-blue-100 tabular-nums whitespace-nowrap">
                      {formatNumber(totals.asus_qty)}
                    </td>
                    <td className="px-3 py-2 text-center border-r border-blue-100 tabular-nums whitespace-nowrap">
                      {totals.market_share_pct}%
                    </td>
                    <td className="px-3 py-2 text-center border-r border-blue-100 tabular-nums whitespace-nowrap">
                      {formatNumber(totals.gap)}
                    </td>
                    <td className="px-3 py-2 text-center border-r border-blue-100 tabular-nums whitespace-nowrap">
                      {formatCurrencyExact(totals.asus_revenue)}
                    </td>
                    <td className="px-3 py-2 text-left border-r border-blue-100" />
                    <td className="px-3 py-2 text-center" />
                  </tr>
                )}
              </thead>

              <tbody className="divide-y divide-slate-100">
                {sortedItems.map((row) => {
                  const isEditing = editingId === row.id;
                  return (
                    <tr
                      key={row.id}
                      onDoubleClick={() => {
                        if (!isEditing) startEdit(row);
                      }}
                      className="bg-white hover:bg-blue-50/45 transition-colors"
                    >
                      <td className="px-3 py-1.5 text-left font-semibold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                        {row.week}
                      </td>
                      <td className="px-3 py-1.5 text-center text-slate-700 border-r border-slate-100 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={editMonth}
                            onChange={(e) => setEditMonth(e.target.value)}
                            className="rounded border border-blue-400 bg-white px-1.5 py-0.5 text-xs"
                          >
                            <option value="">—</option>
                            {MONTHS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        ) : (
                          row.month || <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-center border-r border-slate-100 whitespace-nowrap">
                        {row.category.toUpperCase() === 'ALL' ? (
                          <span className="inline-block rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                            ALL
                          </span>
                        ) : (
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(row.category)}`}
                          >
                            {row.category}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-center font-semibold text-slate-900 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={editTamQty}
                            onChange={(e) => setEditTamQty(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(row);
                              if (e.key === 'Escape') cancelEdit();
                            }}
                            autoFocus
                            className="w-24 rounded border border-blue-400 px-2 py-0.5 text-center text-xs tabular-nums focus:outline-none"
                          />
                        ) : (
                          formatNumber(row.tam_qty)
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-center font-medium text-slate-800 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        {formatNumber(row.asus_qty)}
                      </td>
                      <td className="px-3 py-1.5 text-center border-r border-slate-100 tabular-nums whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            row.market_share_pct >= 50
                              ? 'bg-emerald-50 text-emerald-700'
                              : row.market_share_pct >= 25
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {row.market_share_pct}%
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-center border-r border-slate-100 tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.gap <= 0
                              ? 'font-semibold text-emerald-700'
                              : 'text-slate-700'
                          }
                        >
                          {formatNumber(row.gap)}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-center text-slate-800 border-r border-slate-100 tabular-nums whitespace-nowrap">
                        {formatCurrencyExact(row.asus_revenue)}
                      </td>
                      <td className="px-3 py-1.5 text-left text-slate-600 border-r border-slate-100 max-w-[240px] truncate">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(row);
                              if (e.key === 'Escape') cancelEdit();
                            }}
                            className="w-full rounded border border-blue-400 px-2 py-0.5 text-xs focus:outline-none"
                          />
                        ) : (
                          row.notes || <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-center whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(row)}
                              disabled={saving}
                              className="rounded p-1 text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                              title="Save"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(row)}
                              className="rounded p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                              title="Edit TAM"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(row)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              title="Delete TAM entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
