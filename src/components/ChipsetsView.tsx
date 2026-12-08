import { useEffect, useState } from 'react';
import { Cpu, Loader2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { formatCurrency, formatCurrencyExact, formatNumber } from '../lib/format';
import type { ChipsetData, SalesFilters } from '../types/sales';

interface ChipsetsViewProps {
  filters: SalesFilters;
  refreshKey: number;
  onSelectDealer: (dealer: string) => void;
  onSelectModel: (model: string) => void;
}

export function ChipsetsView({
  filters,
  refreshKey,
  onSelectDealer,
  onSelectModel,
}: ChipsetsViewProps) {
  const [data, setData] = useState<ChipsetData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getChipsets(filters)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, refreshKey]);

  if (loading && !data) {
    return (
      <div className="flex h-52 items-center justify-center text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!data || data.by_chipset.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-20 text-center">
        <Cpu className="h-10 w-10 text-slate-300 mb-3" />
        <h3 className="text-sm font-semibold text-slate-800">No chipset-tagged rows in current filter</h3>
        <p className="mt-1 text-xs text-slate-500">
          Chipset metrics track rows with a populated Chipset field (e.g., VGA cards like 5060 8G, 5060TI 16G).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Chipset Revenue</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyExact(data.summary.total_revenue)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Total VGA Units</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumber(data.summary.total_qty)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Active Chipsets</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {data.summary.chipset_count}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Buying Dealers</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {data.summary.dealer_count}
          </p>
        </div>
      </div>

      {/* Chipset Breakdown Cards + Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">Chipset Breakdown</h3>
          <p className="text-xs text-slate-500 mb-4">Replaces pivot Chipset tab with instant share &amp; pricing</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Chipset</th>
                  <th className="px-3 py-2.5">Brand</th>
                  <th className="px-3 py-2.5 text-right">Units</th>
                  <th className="px-3 py-2.5 text-right">ECI / IT</th>
                  <th className="px-3 py-2.5 text-right">Avg Price</th>
                  <th className="px-3 py-2.5 text-right">Revenue</th>
                  <th className="px-3 py-2.5 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.by_chipset.map((c) => (
                  <tr key={c.chipset} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-violet-700">{c.chipset}</td>
                    <td className="px-3 py-2.5 text-slate-600">{c.chip_brand || '—'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{formatNumber(c.quantity)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[11px]">
                      <span className="text-sky-700">{formatNumber(c.eci_qty)}</span>
                      <span className="mx-1 text-slate-300">/</span>
                      <span className="text-indigo-700">{formatNumber(c.it_qty)}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatCurrency(c.avg_unit_price)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-slate-900">{formatCurrency(c.revenue)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{c.share_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Revenue by Chipset</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.by_chipset}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="chipset" tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} width={52} />
                <Tooltip
                  formatter={(v: number) => [formatCurrencyExact(v), 'Revenue']}
                  contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="revenue" fill="#7c3aed" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Models & Dealers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Models by Chipset</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="px-4 py-2.5">Chipset</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.models.map((m) => (
                  <tr
                    key={`${m.model_name}-${m.chipset}`}
                    onClick={() => onSelectModel(m.model_name)}
                    className="hover:bg-blue-50/40 cursor-pointer"
                  >
                    <td className="px-4 py-2.5 font-semibold text-blue-700 hover:underline">{m.model_name}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                        {m.chipset}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(m.quantity)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{formatCurrency(m.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Dealers Buying VGA Chipsets</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Dealer</th>
                  <th className="px-4 py-2.5">Chipsets</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.dealers.map((d) => (
                  <tr
                    key={d.dealer_name}
                    onClick={() => onSelectDealer(d.dealer_name)}
                    className="hover:bg-blue-50/40 cursor-pointer"
                  >
                    <td className="px-4 py-2.5 font-semibold text-blue-700 hover:underline">{d.dealer_name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{d.chipsets}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(d.quantity)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{formatCurrency(d.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
