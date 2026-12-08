import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  getCategoryBadgeClass,
  getDistyBadgeClass,
} from '../lib/format';
import type { RecordsResponse, SalesFilters } from '../types/sales';

interface RecordsViewProps {
  filters: SalesFilters;
  refreshKey: number;
  onSelectDealer: (dealer: string) => void;
  onSelectModel: (model: string) => void;
}

const PAGE_SIZE = 50;

export function RecordsView({
  filters,
  refreshKey,
  onSelectDealer,
  onSelectModel,
}: RecordsViewProps) {
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [sortBy, setSortBy] = useState('invoice_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setPage(0);
  }, [filters, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getRecords(filters, {
        sortBy,
        sortDir,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, sortBy, sortDir, page, refreshKey]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'dealer_name' || col === 'model_name' ? 'asc' : 'desc');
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

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Sales Transactions ({formatNumber(data?.total ?? 0)})
          </h2>
          <p className="text-xs text-slate-500">
            All invoice line items from <span className="font-medium">All Disti</span> matching your filters
          </p>
        </div>
        {data && (
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <span className="text-slate-500">
              Units: <strong className="text-slate-900">{formatNumber(data.total_qty)}</strong>
            </span>
            <span className="text-slate-500">
              Revenue: <strong className="text-slate-900">{formatCurrencyExact(data.total_revenue)}</strong>
            </span>
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className="flex h-52 items-center justify-center text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">
          No transactions match your current filters.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                <tr>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('week')} className="hover:text-slate-800 cursor-pointer">
                      Wk <SortIcon col="week" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('disty')} className="hover:text-slate-800 cursor-pointer">
                      Disty <SortIcon col="disty" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('invoice_date')} className="hover:text-slate-800 cursor-pointer">
                      Date <SortIcon col="invoice_date" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('invoice_no')} className="hover:text-slate-800 cursor-pointer">
                      Invoice <SortIcon col="invoice_no" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('dealer_name')} className="hover:text-slate-800 cursor-pointer">
                      Dealer <SortIcon col="dealer_name" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('model_name')} className="hover:text-slate-800 cursor-pointer">
                      Model <SortIcon col="model_name" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3">
                    <button type="button" onClick={() => toggleSort('category')} className="hover:text-slate-800 cursor-pointer">
                      Cat <SortIcon col="category" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('quantity')} className="hover:text-slate-800 cursor-pointer">
                      Qty <SortIcon col="quantity" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('unit_price')} className="hover:text-slate-800 cursor-pointer">
                      Unit $ <SortIcon col="unit_price" />
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('revenue')} className="hover:text-slate-800 cursor-pointer">
                      Revenue <SortIcon col="revenue" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="px-3.5 py-2.5 font-medium text-slate-700 whitespace-nowrap">{r.week}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getDistyBadgeClass(r.disty)}`}>
                        {r.disty}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-500 whitespace-nowrap">{r.invoice_date || '—'}</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-500 whitespace-nowrap">{r.invoice_no || '—'}</td>
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectDealer(r.dealer_name)}
                        className="font-medium text-slate-900 hover:text-blue-700 hover:underline text-left cursor-pointer"
                      >
                        {r.dealer_name}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectModel(r.model_name)}
                        className="font-medium text-blue-700 hover:underline text-left cursor-pointer"
                      >
                        {r.model_name}
                      </button>
                      {r.chipset && (
                        <span className="ml-1.5 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                          {r.chipset}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(r.category)}`}>
                        {r.category}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums font-medium text-slate-800">{formatNumber(r.quantity)}</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-500">{formatCurrency(r.unit_price)}</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-slate-900">{formatCurrencyExact(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            <span className="tabular-nums">
              Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data.total)} of{' '}
              {formatNumber(data.total)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-2 tabular-nums font-medium text-slate-700">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
