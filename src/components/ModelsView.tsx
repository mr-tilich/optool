import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, Cpu, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatNumber, getCategoryBadgeClass } from '../lib/format';
import type { ModelRow, SalesFilters } from '../types/sales';

interface ModelsViewProps {
  filters: SalesFilters;
  refreshKey: number;
  onSelectModel: (model: string) => void;
}

export function ModelsView({ filters, refreshKey, onSelectModel }: ModelsViewProps) {
  const [rows, setRows] = useState<ModelRow[]>([]);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('revenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getModels(filters, sortBy, sortDir)
      .then((res) => {
        if (!cancelled) {
          setRows(res.items);
          setTotalRevenue(res.total_revenue);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, sortBy, sortDir, refreshKey]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'model_name' || col === 'category' ? 'asc' : 'desc');
    }
  };

  const SortIcon = ({ col }: { col: string }) => {
    if (sortBy !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="inline h-3 w-3 ml-1" />
    ) : (
      <ArrowUp className="inline h-3 w-3 ml-1" />
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Product Models ({rows.length})
          </h2>
          <p className="text-xs text-slate-500">
            Ranked by revenue &amp; quantity — click any model to see which dealers buy it
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          Filtered Total:{' '}
          <span className="font-bold text-slate-900">{formatCurrency(totalRevenue)}</span>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex h-52 items-center justify-center text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">
          No models match your current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3 w-12">#</th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('model_name')} className="hover:text-slate-800 cursor-pointer">
                    Model <SortIcon col="model_name" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('category')} className="hover:text-slate-800 cursor-pointer">
                    Category <SortIcon col="category" />
                  </button>
                </th>
                <th className="px-4 py-3">Chipset</th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('quantity')} className="hover:text-slate-800 cursor-pointer">
                    Units <SortIcon col="quantity" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">ECI / IT Qty</th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('avg_unit_price')} className="hover:text-slate-800 cursor-pointer">
                    Avg Price <SortIcon col="avg_unit_price" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('revenue')} className="hover:text-slate-800 cursor-pointer">
                    Revenue <SortIcon col="revenue" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('dealers_count')} className="hover:text-slate-800 cursor-pointer">
                    Dealers <SortIcon col="dealers_count" />
                  </button>
                </th>
                <th className="px-3 py-3 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr
                  key={row.model_name}
                  onClick={() => onSelectModel(row.model_name)}
                  className="hover:bg-blue-50/40 transition cursor-pointer group"
                >
                  <td className="px-4 py-3 text-slate-400 font-semibold tabular-nums">
                    {row.rank}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 group-hover:text-blue-700">
                    {row.model_name}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(row.category)}`}>
                      {row.category}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {row.chipset ? (
                      <span className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                        <Cpu className="h-3 w-3" />
                        {row.chipset}
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-800 tabular-nums">
                    {formatNumber(row.quantity)}
                  </td>
                  <td className="px-4 py-3 text-right text-[11px] tabular-nums whitespace-nowrap">
                    <span className="text-sky-700 font-medium">{formatNumber(row.eci_qty)}</span>
                    <span className="mx-1 text-slate-300">/</span>
                    <span className="text-indigo-700 font-medium">{formatNumber(row.it_qty)}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                    {formatCurrency(row.avg_unit_price)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                    {formatCurrency(row.revenue)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                    {row.dealers_count}
                  </td>
                  <td className="px-3 py-3 text-slate-300 group-hover:text-blue-600">
                    <ChevronRight className="h-4 w-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
