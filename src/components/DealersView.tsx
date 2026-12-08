import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  formatCurrency,
  formatNumber,
  getCategoryBadgeClass,
  getDistyBadgeClass,
} from '../lib/format';
import type { DealerRow, SalesFilters } from '../types/sales';

interface DealersViewProps {
  filters: SalesFilters;
  refreshKey: number;
  onSelectDealer: (dealer: string) => void;
}

export function DealersView({ filters, refreshKey, onSelectDealer }: DealersViewProps) {
  const [rows, setRows] = useState<DealerRow[]>([]);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('revenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getDealers(filters, sortBy, sortDir)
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
      setSortDir(col === 'dealer_name' ? 'asc' : 'desc');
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
            Dealer Leaderboard ({rows.length})
          </h2>
          <p className="text-xs text-slate-500">
            Click any dealer to inspect their category mix, purchased models, and invoice history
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
          No dealers match your current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3 w-12">#</th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('dealer_name')} className="hover:text-slate-800 cursor-pointer">
                    Dealer <SortIcon col="dealer_name" />
                  </button>
                </th>
                <th className="px-4 py-3">Top Cat</th>
                <th className="px-4 py-3">Disty</th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('quantity')} className="hover:text-slate-800 cursor-pointer">
                    Units <SortIcon col="quantity" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('revenue')} className="hover:text-slate-800 cursor-pointer">
                    Revenue <SortIcon col="revenue" />
                  </button>
                </th>
                <th className="px-4 py-3 w-36">Share</th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('models_count')} className="hover:text-slate-800 cursor-pointer">
                    Models <SortIcon col="models_count" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('active_weeks')} className="hover:text-slate-800 cursor-pointer">
                    Wks <SortIcon col="active_weeks" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('last_invoice_date')} className="hover:text-slate-800 cursor-pointer">
                    Last Order <SortIcon col="last_invoice_date" />
                  </button>
                </th>
                <th className="px-3 py-3 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr
                  key={row.dealer_name}
                  onClick={() => onSelectDealer(row.dealer_name)}
                  className="hover:bg-blue-50/40 transition cursor-pointer group"
                >
                  <td className="px-4 py-3 text-slate-400 font-semibold tabular-nums">
                    {row.rank}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900 group-hover:text-blue-700">
                      {row.dealer_name}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {row.invoices} invoices · {row.categories_count} categories
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {row.top_category && (
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(row.top_category)}`}>
                        {row.top_category}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {row.disties.map((d) => (
                        <span
                          key={d}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getDistyBadgeClass(d)}`}
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-slate-800 tabular-nums">
                    {formatNumber(row.quantity)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                    {formatCurrency(row.revenue)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.min(Math.max(row.share_pct * 3, 4), 100)}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-[11px] text-slate-500 tabular-nums">
                        {row.share_pct}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                    {row.models_count}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                    {row.active_weeks}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
                    {row.last_invoice_date || '—'}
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
