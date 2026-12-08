import { useEffect, useState } from 'react';
import {
  Building2,
  Cpu,
  Loader2,
  Package,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import {
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  getCategoryBadgeClass,
  getDistyBadgeClass,
} from '../lib/format';
import type { DealerDetail, ModelDetail, SalesFilters } from '../types/sales';

interface DealerDrawerProps {
  dealerName: string | null;
  filters: SalesFilters;
  onClose: () => void;
  onSelectModel: (modelName: string) => void;
}

export function DealerDrawer({
  dealerName,
  filters,
  onClose,
  onSelectModel,
}: DealerDrawerProps) {
  const [data, setData] = useState<DealerDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!dealerName) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .getDealerDetail(dealerName, filters)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dealerName, filters]);

  if (!dealerName) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                Dealer Sales Profile
              </p>
              <h2 className="truncate text-lg font-bold text-slate-900">{dealerName}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading || !data ? (
            <div className="flex h-48 items-center justify-center text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <>
              {/* Quick KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Total Revenue</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatCurrency(data.summary.total_revenue)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Units Bought</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatNumber(data.summary.total_qty)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Models / Cats</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {data.summary.unique_models}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      / {data.summary.categories_count}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">ECI / IT Split</p>
                  <p className="mt-1 text-xs font-semibold tabular-nums text-sky-700">
                    ECI {formatCurrency(data.summary.eci_revenue)}
                  </p>
                  <p className="text-xs font-semibold tabular-nums text-indigo-700">
                    IT {formatCurrency(data.summary.it_revenue)}
                  </p>
                </div>
              </div>

              {/* Category Mix + Weekly Trend */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                    Category Mix
                  </h3>
                  <div className="space-y-2.5">
                    {data.by_category.map((c) => (
                      <div key={c.category}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getCategoryBadgeClass(c.category)}`}>
                            {c.category}
                          </span>
                          <span className="tabular-nums text-slate-700 font-medium">
                            {formatCurrency(c.revenue)} · {formatNumber(c.quantity)}u ({c.share_pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${Math.max(c.share_pct, 3)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                    Weekly Spend
                  </h3>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.weekly_trend}>
                        <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} width={48} />
                        <Tooltip
                          formatter={(val: number) => [formatCurrencyExact(val), 'Revenue']}
                          contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }}
                        />
                        <Bar dataKey="revenue" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Models Bought */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  Models Purchased ({data.models.length})
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2">Cat</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Avg Price</th>
                        <th className="px-3 py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.models.map((m) => (
                        <tr key={m.model_name} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => onSelectModel(m.model_name)}
                              className="font-medium text-blue-700 hover:underline text-left cursor-pointer"
                            >
                              {m.model_name}
                            </button>
                            {m.chipset && (
                              <span className="ml-1.5 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                                {m.chipset}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(m.category)}`}>
                              {m.category}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{formatNumber(m.quantity)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-500">{formatCurrency(m.avg_unit_price)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">{formatCurrency(m.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Invoices */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  Invoice History ({data.invoices.length})
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Wk / Disty</th>
                        <th className="px-3 py-2">Invoice</th>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.invoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 tabular-nums text-slate-500 whitespace-nowrap">{inv.invoice_date || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="mr-1 text-slate-600 font-medium">{inv.week}</span>
                            <span className={`rounded border px-1 py-0.5 text-[10px] font-semibold ${getDistyBadgeClass(inv.disty)}`}>
                              {inv.disty}
                            </span>
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-600">{inv.invoice_no || '—'}</td>
                          <td className="px-3 py-2 font-medium text-slate-800 max-w-[180px] truncate">{inv.model_name}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatNumber(inv.quantity)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatCurrency(inv.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface ModelDrawerProps {
  modelName: string | null;
  filters: SalesFilters;
  onClose: () => void;
  onSelectDealer: (dealerName: string) => void;
}

export function ModelDrawer({
  modelName,
  filters,
  onClose,
  onSelectDealer,
}: ModelDrawerProps) {
  const [data, setData] = useState<ModelDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!modelName) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .getModelDetail(modelName, filters)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modelName, filters]);

  if (!modelName) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Package className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
                Model Performance
              </p>
              <h2 className="truncate text-lg font-bold text-slate-900">{modelName}</h2>
              {data?.summary && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClass(data.summary.category)}`}>
                    {data.summary.category}
                  </span>
                  {data.summary.chipset && (
                    <span className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                      <Cpu className="h-3 w-3" />
                      {data.summary.chipset}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading || !data ? (
            <div className="flex h-48 items-center justify-center text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Revenue</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatCurrency(data.summary.total_revenue)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Units Sold</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatNumber(data.summary.total_qty)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Avg Price</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {formatCurrency(data.summary.avg_unit_price)}
                  </p>
                  <p className="text-[10px] text-slate-400 tabular-nums">
                    ${data.summary.min_unit_price}–${data.summary.max_unit_price}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Buying Dealers</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                    {data.summary.dealers_count}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Weekly Volume (Units)
                </h3>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.weekly_trend}>
                      <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
                      <Tooltip
                        formatter={(val: number) => [formatNumber(val), 'Units']}
                        contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }}
                      />
                      <Bar dataKey="quantity" fill="#7c3aed" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  Dealers Buying This Model ({data.dealers.length})
                </h3>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Dealer</th>
                        <th className="px-3 py-2">Disty</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Avg Price</th>
                        <th className="px-3 py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.dealers.map((d) => (
                        <tr key={d.dealer_name} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => onSelectDealer(d.dealer_name)}
                              className="font-medium text-blue-700 hover:underline text-left cursor-pointer"
                            >
                              {d.dealer_name}
                            </button>
                          </td>
                          <td className="px-3 py-2 text-slate-500">{d.disties}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{formatNumber(d.quantity)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-500">{formatCurrency(d.avg_unit_price)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">{formatCurrency(d.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
