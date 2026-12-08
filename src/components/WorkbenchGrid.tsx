import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  Columns3,
  Copy,
  Filter,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  RefreshCw,
} from 'lucide-react';
import {
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  getCategoryBadgeClass,
  getDistyBadgeClass,
} from '../lib/format';
import type {
  WorkbenchGroupBy,
  WorkbenchResponse,
  WorkbenchRow,
} from '../types/sales';

export type ViewPreset = 'all' | 'weekly_qty' | 'weekly_rev' | 'disty_split' | 'compact';

interface ColumnDef {
  id: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  minWidth?: number;
  getValue: (row: WorkbenchRow) => string | number;
  format?: (row: WorkbenchRow) => React.ReactNode;
  getTotal?: (data: WorkbenchResponse) => React.ReactNode;
}

interface WorkbenchGridProps {
  data: WorkbenchResponse | null;
  loading: boolean;
  groupBy: WorkbenchGroupBy;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onRefresh: () => void;
  onFilterDealer: (dealer: string) => void;
  onFilterModel: (model: string) => void;
  onFilterCategory: (category: string) => void;
  onSelectDealer: (dealer: string) => void;
  onSelectModel: (model: string) => void;
  onOpenImport: () => void;
  totalDbRows: number;
  resetSignal: number;
}

export function WorkbenchGrid({
  data,
  loading,
  groupBy,
  fullscreen,
  onToggleFullscreen,
  onRefresh,
  onFilterDealer,
  onFilterModel,
  onFilterCategory,
  onSelectDealer,
  onSelectModel,
  onOpenImport,
  totalDbRows,
  resetSignal,
}: WorkbenchGridProps) {
  const [preset, setPreset] = useState<ViewPreset>('all');
  const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>({});
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [sortCol, setSortCol] = useState<string>('revenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [toast, setToast] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    row: WorkbenchRow;
  } | null>(null);

  const colMenuRef = useRef<HTMLDivElement>(null);
  const presetMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPreset('all');
    setHiddenCols({});
    setSortCol(groupBy === 'weekly' ? 'week' : 'revenue');
    setSortDir(groupBy === 'weekly' ? 'asc' : 'desc');
  }, [groupBy, resetSignal]);

  useEffect(() => {
    const closeMenus = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setColMenuOpen(false);
      }
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setColMenuOpen(false);
        setPresetMenuOpen(false);
        if (fullscreen) onToggleFullscreen();
      }
    };
    window.addEventListener('mousedown', closeMenus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', closeMenus);
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreen, onToggleFullscreen]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  const weeks = data?.weeks ?? [];

  const allColumns = useMemo<ColumnDef[]>(() => {
    if (groupBy === 'raw') {
      return [
        {
          id: 'dealer_name',
          label: 'Dealer',
          align: 'left',
          minWidth: 185,
          getValue: (r) => r.dealer_name || '',
          format: (r) => <span className="font-medium text-slate-900">{r.dealer_name}</span>,
          getTotal: (d) => `TOTAL (${formatNumber(d.totals.row_count)})`,
        },
        {
          id: 'model_name',
          label: 'Model',
          align: 'left',
          minWidth: 190,
          getValue: (r) => r.model_name || '',
          format: (r) => <span className="text-slate-800">{r.model_name}</span>,
        },
        {
          id: 'category',
          label: 'Category',
          align: 'center',
          minWidth: 85,
          getValue: (r) => r.category || '',
          format: (r) =>
            r.category ? (
              <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(r.category)}`}>
                {r.category}
              </span>
            ) : (
              '—'
            ),
        },
        {
          id: 'quantity',
          label: 'Qty',
          align: 'center',
          minWidth: 72,
          getValue: (r) => r.quantity ?? 0,
          format: (r) => formatNumber(r.quantity),
          getTotal: (d) => formatNumber(d.totals.quantity),
        },
        {
          id: 'unit_price',
          label: 'Unit Price',
          align: 'center',
          minWidth: 88,
          getValue: (r) => r.unit_price ?? 0,
          format: (r) => formatCurrency(r.unit_price ?? 0),
          getTotal: (d) => formatCurrency(d.totals.avg_unit_price),
        },
        {
          id: 'revenue',
          label: 'Revenue',
          align: 'center',
          minWidth: 100,
          getValue: (r) => r.revenue ?? 0,
          format: (r) => <span className="font-semibold text-slate-900">{formatCurrencyExact(r.revenue)}</span>,
          getTotal: (d) => formatCurrencyExact(d.totals.revenue),
        },
        {
          id: 'week',
          label: 'Week',
          align: 'center',
          minWidth: 66,
          getValue: (r) => r.week || '',
        },
        {
          id: 'disty',
          label: 'Disty',
          align: 'center',
          minWidth: 66,
          getValue: (r) => r.disty || '',
          format: (r) =>
            r.disty ? (
              <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getDistyBadgeClass(r.disty)}`}>
                {r.disty}
              </span>
            ) : (
              '—'
            ),
        },
        {
          id: 'month',
          label: 'Month',
          align: 'center',
          minWidth: 66,
          getValue: (r) => r.month || '',
        },
        {
          id: 'invoice_date',
          label: 'Invoice Date',
          align: 'center',
          minWidth: 98,
          getValue: (r) => r.invoice_date || '',
        },
        {
          id: 'invoice_no',
          label: 'Invoice No.',
          align: 'center',
          minWidth: 92,
          getValue: (r) => r.invoice_no || '',
        },
        {
          id: 'chipset',
          label: 'Chipset',
          align: 'center',
          minWidth: 94,
          getValue: (r) => r.chipset || '',
          format: (r) =>
            r.chipset ? (
              <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                {r.chipset}
              </span>
            ) : (
              <span className="text-slate-300">—</span>
            ),
        },
        {
          id: 'chip_brand',
          label: 'Chip Brand',
          align: 'center',
          minWidth: 84,
          getValue: (r) => r.chip_brand || '',
          format: (r) => r.chip_brand || <span className="text-slate-300">—</span>,
        },
      ];
    }

    if (groupBy === 'weekly') {
      return [
        {
          id: 'week',
          label: 'Week',
          align: 'left',
          minWidth: 100,
          getValue: (r) => r.week || '',
          format: (r) => <span className="font-semibold text-slate-900">{r.week}</span>,
          getTotal: (d) => `TOTAL (${d.totals.row_count} Wks)`,
        },
        {
          id: 'month',
          label: 'Month',
          align: 'center',
          minWidth: 80,
          getValue: (r) => r.month || '',
        },
        {
          id: 'quantity',
          label: 'Total Qty',
          align: 'center',
          minWidth: 90,
          getValue: (r) => r.quantity ?? 0,
          format: (r) => <span className="font-semibold">{formatNumber(r.quantity)}</span>,
          getTotal: (d) => formatNumber(d.totals.quantity),
        },
        {
          id: 'revenue',
          label: 'Total Revenue',
          align: 'center',
          minWidth: 115,
          getValue: (r) => r.revenue ?? 0,
          format: (r) => <span className="font-semibold text-slate-900">{formatCurrencyExact(r.revenue)}</span>,
          getTotal: (d) => formatCurrencyExact(d.totals.revenue),
        },
        {
          id: 'share_pct',
          label: 'Share %',
          align: 'center',
          minWidth: 80,
          getValue: (r) => r.share_pct ?? 0,
          format: (r) => `${r.share_pct ?? 0}%`,
          getTotal: () => '100%',
        },
        {
          id: 'eci_qty',
          label: 'ECI Qty',
          align: 'center',
          minWidth: 85,
          getValue: (r) => r.eci_qty ?? 0,
          format: (r) => formatNumber(r.eci_qty ?? 0),
          getTotal: (d) => formatNumber(d.totals.eci_qty),
        },
        {
          id: 'it_qty',
          label: 'IT Qty',
          align: 'center',
          minWidth: 85,
          getValue: (r) => r.it_qty ?? 0,
          format: (r) => formatNumber(r.it_qty ?? 0),
          getTotal: (d) => formatNumber(d.totals.it_qty),
        },
        {
          id: 'eci_revenue',
          label: 'ECI Revenue',
          align: 'center',
          minWidth: 110,
          getValue: (r) => r.eci_revenue ?? 0,
          format: (r) => formatCurrency(r.eci_revenue ?? 0),
          getTotal: (d) => formatCurrency(d.totals.eci_revenue),
        },
        {
          id: 'it_revenue',
          label: 'IT Revenue',
          align: 'center',
          minWidth: 110,
          getValue: (r) => r.it_revenue ?? 0,
          format: (r) => formatCurrency(r.it_revenue ?? 0),
          getTotal: (d) => formatCurrency(d.totals.it_revenue),
        },
        {
          id: 'dealers_count',
          label: 'Active Dealers',
          align: 'center',
          minWidth: 100,
          getValue: (r) => r.dealers_count ?? 0,
          format: (r) => formatNumber(r.dealers_count ?? 0),
        },
        {
          id: 'models_count',
          label: 'Models',
          align: 'center',
          minWidth: 80,
          getValue: (r) => r.models_count ?? 0,
          format: (r) => formatNumber(r.models_count ?? 0),
        },
        {
          id: 'avg_unit_price',
          label: 'Avg Unit $',
          align: 'center',
          minWidth: 92,
          getValue: (r) => r.avg_unit_price ?? 0,
          format: (r) => formatCurrency(r.avg_unit_price ?? 0),
          getTotal: (d) => formatCurrency(d.totals.avg_unit_price),
        },
      ];
    }

    // Grouped modes: dealer, model, dealer_model
    const cols: ColumnDef[] = [];

    if (groupBy === 'dealer' || groupBy === 'dealer_model') {
      cols.push({
        id: 'dealer_name',
        label: 'Dealer',
        align: 'left',
        minWidth: 195,
        getValue: (r) => r.dealer_name || '',
        format: (r) => <span className="font-medium text-slate-900">{r.dealer_name}</span>,
        getTotal: (d) => `TOTAL (${formatNumber(d.totals.row_count)})`,
      });
    }

    if (groupBy === 'model' || groupBy === 'dealer_model') {
      cols.push({
        id: 'model_name',
        label: 'Model',
        align: 'left',
        minWidth: 195,
        getValue: (r) => r.model_name || '',
        format: (r) => <span className="font-medium text-slate-900">{r.model_name}</span>,
        getTotal:
          groupBy === 'model'
            ? (d) => `TOTAL (${formatNumber(d.totals.row_count)})`
            : undefined,
      });
    }

    cols.push(
      {
        id: 'category',
        label: groupBy === 'dealer' ? 'Top Cat' : 'Category',
        align: 'center',
        minWidth: 82,
        getValue: (r) => r.category || '',
        format: (r) =>
          r.category ? (
            <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(r.category)}`}>
              {r.category}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'quantity',
        label: 'Total Qty',
        align: 'center',
        minWidth: 84,
        getValue: (r) => r.quantity ?? 0,
        format: (r) => <span className="font-semibold text-slate-900">{formatNumber(r.quantity)}</span>,
        getTotal: (d) => formatNumber(d.totals.quantity),
      },
      {
        id: 'revenue',
        label: 'Total Revenue',
        align: 'center',
        minWidth: 108,
        getValue: (r) => r.revenue ?? 0,
        format: (r) => <span className="font-semibold text-slate-900">{formatCurrencyExact(r.revenue)}</span>,
        getTotal: (d) => formatCurrencyExact(d.totals.revenue),
      },
      {
        id: 'share_pct',
        label: 'Share %',
        align: 'center',
        minWidth: 74,
        getValue: (r) => r.share_pct ?? 0,
        format: (r) => `${r.share_pct ?? 0}%`,
        getTotal: () => '100%',
      },
    );

    // Dynamic per-week Qty columns (just like Sell In N-4, N-3, N-2, N-1 in screenshot!)
    for (const w of weeks) {
      cols.push({
        id: `wk_qty_${w}`,
        label: `${w} Qty`,
        align: 'center',
        minWidth: 74,
        getValue: (r) => r.week_qty?.[w] ?? 0,
        format: (r) => {
          const val = r.week_qty?.[w] ?? 0;
          return val > 0 ? (
            <span className="font-medium text-slate-900">{formatNumber(val)}</span>
          ) : (
            <span className="text-slate-300">0</span>
          );
        },
        getTotal: (d) => formatNumber(d.totals.week_qty[w] ?? 0),
      });
    }

    // Dynamic per-week Revenue columns
    for (const w of weeks) {
      cols.push({
        id: `wk_rev_${w}`,
        label: `${w} Rev`,
        align: 'center',
        minWidth: 88,
        getValue: (r) => r.week_rev?.[w] ?? 0,
        format: (r) => {
          const val = r.week_rev?.[w] ?? 0;
          return val > 0 ? (
            <span className="text-slate-800">{formatCurrency(val)}</span>
          ) : (
            <span className="text-slate-300">$0</span>
          );
        },
        getTotal: (d) => formatCurrency(d.totals.week_rev[w] ?? 0),
      });
    }

    cols.push(
      {
        id: 'eci_qty',
        label: 'ECI Qty',
        align: 'center',
        minWidth: 76,
        getValue: (r) => r.eci_qty ?? 0,
        format: (r) => formatNumber(r.eci_qty ?? 0),
        getTotal: (d) => formatNumber(d.totals.eci_qty),
      },
      {
        id: 'it_qty',
        label: 'IT Qty',
        align: 'center',
        minWidth: 74,
        getValue: (r) => r.it_qty ?? 0,
        format: (r) => formatNumber(r.it_qty ?? 0),
        getTotal: (d) => formatNumber(d.totals.it_qty),
      },
      {
        id: 'eci_revenue',
        label: 'ECI Rev',
        align: 'center',
        minWidth: 92,
        getValue: (r) => r.eci_revenue ?? 0,
        format: (r) => formatCurrency(r.eci_revenue ?? 0),
        getTotal: (d) => formatCurrency(d.totals.eci_revenue),
      },
      {
        id: 'it_revenue',
        label: 'IT Rev',
        align: 'center',
        minWidth: 92,
        getValue: (r) => r.it_revenue ?? 0,
        format: (r) => formatCurrency(r.it_revenue ?? 0),
        getTotal: (d) => formatCurrency(d.totals.it_revenue),
      },
      {
        id: 'avg_unit_price',
        label: 'Avg $',
        align: 'center',
        minWidth: 80,
        getValue: (r) => r.avg_unit_price ?? 0,
        format: (r) => formatCurrency(r.avg_unit_price ?? 0),
        getTotal: (d) => formatCurrency(d.totals.avg_unit_price),
      },
    );

    if (groupBy === 'dealer') {
      cols.push(
        {
          id: 'models_count',
          label: 'Models',
          align: 'center',
          minWidth: 72,
          getValue: (r) => r.models_count ?? 0,
          format: (r) => formatNumber(r.models_count ?? 0),
        },
        {
          id: 'last_invoice_date',
          label: 'Last Order',
          align: 'center',
          minWidth: 95,
          getValue: (r) => r.last_invoice_date || '',
        },
      );
    } else if (groupBy === 'model') {
      cols.push(
        {
          id: 'chipset',
          label: 'Chipset',
          align: 'center',
          minWidth: 88,
          getValue: (r) => r.chipset || '',
          format: (r) =>
            r.chipset ? (
              <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                {r.chipset}
              </span>
            ) : (
              <span className="text-slate-300">—</span>
            ),
        },
        {
          id: 'dealers_count',
          label: 'Dealers',
          align: 'center',
          minWidth: 74,
          getValue: (r) => r.dealers_count ?? 0,
          format: (r) => formatNumber(r.dealers_count ?? 0),
        },
      );
    }

    return cols;
  }, [groupBy, weeks]);

  // Apply view presets cleanly
  const presetColumnIds = useMemo<Set<string> | null>(() => {
    if (preset === 'all') {
      // In 'all' preset for grouped views, show weekly Qty + ECI/IT by default (hide redundant wk_rev unless chosen)
      if (groupBy === 'dealer' || groupBy === 'model' || groupBy === 'dealer_model') {
        return new Set(
          allColumns
            .filter((c) => !c.id.startsWith('wk_rev_'))
            .map((c) => c.id),
        );
      }
      return null;
    }
    if (preset === 'weekly_qty') {
      return new Set([
        'dealer_name',
        'model_name',
        'category',
        'quantity',
        'revenue',
        ...weeks.map((w) => `wk_qty_${w}`),
        'week',
        'disty',
      ]);
    }
    if (preset === 'weekly_rev') {
      return new Set([
        'dealer_name',
        'model_name',
        'category',
        'revenue',
        'share_pct',
        ...weeks.map((w) => `wk_rev_${w}`),
        'week',
        'unit_price',
      ]);
    }
    if (preset === 'disty_split') {
      return new Set([
        'dealer_name',
        'model_name',
        'week',
        'category',
        'disty',
        'quantity',
        'revenue',
        'eci_qty',
        'it_qty',
        'eci_revenue',
        'it_revenue',
        'share_pct',
      ]);
    }
    // compact
    return new Set([
      'dealer_name',
      'model_name',
      'week',
      'category',
      'quantity',
      'revenue',
      'disty',
    ]);
  }, [preset, groupBy, allColumns, weeks]);

  const visibleColumns = useMemo(() => {
    return allColumns.filter((col) => {
      if (hiddenCols[col.id] === true) return false;
      if (hiddenCols[col.id] === false) return true;
      if (presetColumnIds) return presetColumnIds.has(col.id);
      return true;
    });
  }, [allColumns, hiddenCols, presetColumnIds]);

  const sortedItems = useMemo(() => {
    if (!data?.items) return [];
    const col = allColumns.find((c) => c.id === sortCol);
    if (!col) return data.items;
    const copy = [...data.items];
    copy.sort((a, b) => {
      const av = col.getValue(a);
      const bv = col.getValue(b);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [data, allColumns, sortCol, sortDir]);

  const handleSort = (id: string) => {
    if (sortCol === id) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(id);
      setSortDir(id === 'dealer_name' || id === 'model_name' || id === 'week' ? 'asc' : 'desc');
    }
  };

  const handleRowContextMenu = (e: React.MouseEvent, row: WorkbenchRow) => {
    e.preventDefault();
    const menuW = 240;
    const menuH = 230;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
    setContextMenu({ x, y, row });
  };

  const copyRowToClipboard = async (row: WorkbenchRow) => {
    const line = visibleColumns
      .map((c) => String(c.getValue(row)))
      .join('\t');
    try {
      await navigator.clipboard.writeText(line);
      showToast('Row copied to clipboard (ready to paste in Excel)');
    } catch {
      showToast('Copy failed — clipboard permission blocked');
    }
  };

  const presetLabels: Record<ViewPreset, string> = {
    all: `All Columns (${visibleColumns.length})`,
    weekly_qty: `Weekly Qty (${visibleColumns.length})`,
    weekly_rev: `Weekly Revenue (${visibleColumns.length})`,
    disty_split: `ECI vs IT Split (${visibleColumns.length})`,
    compact: `Compact (${visibleColumns.length})`,
  };

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Section 3 Toolbar (matches screenshot exact bar) */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-bold text-slate-800 mr-1">
            3. Analysis Results <span className="font-semibold text-slate-500">(Right Click for Menu)</span>
          </h2>

          {/* View Preset dropdown */}
          <div ref={presetMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setPresetMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <span>{presetLabels[preset]}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
            {presetMenuOpen && (
              <div className="absolute left-0 top-full z-40 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {(Object.keys(presetLabels) as ViewPreset[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPreset(key);
                      setHiddenCols({});
                      setPresetMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                      preset === key
                        ? 'bg-blue-50 font-semibold text-blue-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>
                      {key === 'all'
                        ? 'All Columns'
                        : key === 'weekly_qty'
                          ? 'Weekly Qty Matrix'
                          : key === 'weekly_rev'
                            ? 'Weekly Revenue Matrix'
                            : key === 'disty_split'
                              ? 'ECI vs IT Split'
                              : 'Compact View'}
                    </span>
                    {preset === key && <Check className="h-3.5 w-3.5 text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Manage Columns dropdown */}
          <div ref={colMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <Columns3 className="h-3.5 w-3.5 text-slate-500" />
              <span>Manage Columns</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
            {colMenuOpen && (
              <div className="absolute left-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-100 px-2 pb-1.5 mb-1">
                  <span className="text-[11px] font-semibold text-slate-500">Toggle Columns</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreset('all');
                      setHiddenCols(
                        Object.fromEntries(allColumns.map((c) => [c.id, false])),
                      );
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Show All
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-0.5">
                  {allColumns.map((col) => {
                    const isShown = visibleColumns.some((v) => v.id === col.id);
                    return (
                      <label
                        key={col.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isShown}
                          onChange={() =>
                            setHiddenCols((prev) => ({
                              ...prev,
                              [col.id]: isShown,
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="truncate">{col.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {toast && (
            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              {toast}
            </span>
          )}
        </div>

        {/* Right Controls: Refresh + Fullscreen */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition cursor-pointer ${
              fullscreen
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title={fullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Table Fullscreen'}
          >
            {fullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5 text-slate-500" /> Fullscreen
              </>
            )}
          </button>
        </div>
      </div>

      {/* High-Density Spreadsheet Grid */}
      <div className="flex-1 flex flex-col min-h-0 rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {loading && !data ? (
          <div className="flex flex-1 items-center justify-center text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !data || sortedItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-xs text-slate-500">
            {totalDbRows === 0 ? (
              <>
                <p className="font-semibold text-slate-800 text-sm">Welcome to ASUS OP System</p>
                <p className="mt-1 max-w-sm">
                  No sales data loaded yet. Import your weekly Excel file (<code className="font-semibold text-slate-700">All Disti</code> sheet) to start analyzing.
                </p>
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="mt-4 rounded-lg bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer"
                >
                  1. Load Raw Data (.xlsx)
                </button>
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-700 text-sm">No matching rows found</p>
                <p className="mt-1">Adjust your search or click Reset View to see all records.</p>
              </>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                {/* Column Headers */}
                <tr className="bg-[#f1f5f9] border-b border-slate-200 text-slate-700 select-none">
                  {visibleColumns.map((col) => {
                    const isSorted = sortCol === col.id;
                    return (
                      <th
                        key={col.id}
                        style={{ minWidth: col.minWidth }}
                        onClick={() => handleSort(col.id)}
                        className={`px-3 py-2 font-semibold border-r border-slate-200/70 last:border-r-0 cursor-pointer hover:bg-slate-200/60 transition whitespace-nowrap ${
                          col.align === 'left'
                            ? 'text-left'
                            : col.align === 'right'
                              ? 'text-right'
                              : 'text-center'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label}
                          {isSorted && (
                            <span className="text-[10px] text-blue-600 leading-none">
                              {sortDir === 'desc' ? '▼' : '▲'}
                            </span>
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>

                {/* Sticky Light-Blue TOTAL Summary Row */}
                <tr className="bg-[#eaf2ff] border-b-2 border-blue-200/90 text-[#1d4ed8] font-bold shadow-2xs">
                  {visibleColumns.map((col, idx) => {
                    const totalVal = col.getTotal
                      ? col.getTotal(data)
                      : idx === 0
                        ? `TOTAL (${formatNumber(data.totals.row_count)})`
                        : '';
                    return (
                      <td
                        key={col.id}
                        className={`px-3 py-2 border-r border-blue-100 last:border-r-0 tabular-nums whitespace-nowrap ${
                          col.align === 'left'
                            ? 'text-left'
                            : col.align === 'right'
                              ? 'text-right'
                              : 'text-center'
                        }`}
                      >
                        {totalVal}
                      </td>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {sortedItems.map((row, idx) => (
                  <tr
                    key={row.id ?? `${row.dealer_name}-${row.model_name}-${row.week}-${idx}`}
                    onContextMenu={(e) => handleRowContextMenu(e, row)}
                    onDoubleClick={() => {
                      if (row.dealer_name) onSelectDealer(row.dealer_name);
                      else if (row.model_name) onSelectModel(row.model_name);
                    }}
                    className="bg-white hover:bg-blue-50/45 transition-colors cursor-default"
                  >
                    {visibleColumns.map((col) => (
                      <td
                        key={col.id}
                        className={`px-3 py-1.5 border-r border-slate-100 last:border-r-0 tabular-nums whitespace-nowrap ${
                          col.align === 'left'
                            ? 'text-left'
                            : col.align === 'right'
                              ? 'text-right'
                              : 'text-center'
                        }`}
                      >
                        {col.format ? col.format(row) : col.getValue(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/15 text-xs"
        >
          <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
            <p className="truncate font-semibold text-slate-800">
              {contextMenu.row.dealer_name || contextMenu.row.model_name || contextMenu.row.week}
            </p>
            {contextMenu.row.dealer_name && contextMenu.row.model_name && (
              <p className="truncate text-[11px] text-slate-400">{contextMenu.row.model_name}</p>
            )}
          </div>

          {contextMenu.row.dealer_name && (
            <>
              <button
                type="button"
                onClick={() => {
                  onFilterDealer(contextMenu.row.dealer_name!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
              >
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <span className="truncate">Filter by Dealer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectDealer(contextMenu.row.dealer_name!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 text-blue-500" />
                <span>Open Dealer Sales Brief</span>
              </button>
            </>
          )}

          {contextMenu.row.model_name && (
            <>
              <button
                type="button"
                onClick={() => {
                  onFilterModel(contextMenu.row.model_name!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
              >
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <span className="truncate">Filter by Model</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectModel(contextMenu.row.model_name!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
              >
                <Package className="h-3.5 w-3.5 text-violet-500" />
                <span>Open Model Performance Brief</span>
              </button>
            </>
          )}

          {contextMenu.row.category && (
            <button
              type="button"
              onClick={() => {
                onFilterCategory(contextMenu.row.category!);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
            >
              <Filter className="h-3.5 w-3.5 text-emerald-500" />
              <span>Filter Category ({contextMenu.row.category})</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            onClick={() => {
              copyRowToClipboard(contextMenu.row);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 text-slate-400" />
            <span>Copy Row (for Excel)</span>
          </button>
        </div>
      )}
    </div>
  );
}
