import { useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  DollarSign,
  Layers,
  Package,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactCurrency,
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  getCategoryBadgeClass,
} from '../lib/format';
import type { DashboardData } from '../types/sales';

interface DashboardViewProps {
  data: DashboardData | null;
  loading: boolean;
  onSelectDealer: (dealer: string) => void;
  onSelectModel: (model: string) => void;
  onSelectCategory: (category: string) => void;
  onNavigateTab: (tab: 'dealers' | 'models') => void;
}

const BAR_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#6366f1',
  '#8b5cf6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#64748b',
  '#94a3b8',
];

export function DashboardView({
  data,
  loading,
  onSelectDealer,
  onSelectModel,
  onSelectCategory,
  onNavigateTab,
}: DashboardViewProps) {
  const [trendMetric, setTrendMetric] = useState<'revenue' | 'quantity'>('revenue');
  const [splitByDisty, setSplitByDisty] = useState(true);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  if (!data || data.kpis.line_items === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-20 text-center">
        <TrendingUp className="h-10 w-10 text-slate-300 mb-3" />
        <h3 className="text-base font-semibold text-slate-800">No matching sales records</h3>
        <p className="mt-1 text-xs text-slate-500">
          Try clearing one of your active filters, or import a new weekly Excel file.
        </p>
      </div>
    );
  }

  const { kpis } = data;
  const eciShare = kpis.total_revenue > 0 ? Math.round((kpis.eci_revenue / kpis.total_revenue) * 100) : 0;
  const itShare = kpis.total_revenue > 0 ? 100 - eciShare : 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Revenue</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatCurrencyExact(kpis.total_revenue)}
          </p>
          <div className="mt-3">
            <div className="flex justify-between text-[11px] font-medium text-slate-500 mb-1 tabular-nums">
              <span className="text-sky-700">ECI {eciShare}%</span>
              <span className="text-indigo-700">IT {itShare}%</span>
            </div>
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="bg-sky-500" style={{ width: `${eciShare}%` }} />
              <div className="bg-indigo-500" style={{ width: `${itShare}%` }} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Units Sold</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(kpis.total_qty)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            Avg unit price <span className="font-semibold text-slate-700">{formatCurrency(kpis.avg_unit_price)}</span> · {kpis.line_items} lines
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Dealers</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(kpis.active_dealers)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatNumber(kpis.invoice_count)} invoices · avg {formatCurrency(kpis.avg_order_value)}/inv
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Models Sold</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(kpis.unique_models)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            Across <span className="font-semibold text-slate-700">{kpis.active_categories}</span> product categories
          </p>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Weekly Trend */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Weekly Sales Trend</h3>
              <p className="text-xs text-slate-500">
                Compare weekly momentum across distributors
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTrendMetric('revenue')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    trendMetric === 'revenue'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Revenue
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMetric('quantity')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    trendMetric === 'quantity'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Units
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSplitByDisty((v) => !v)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  splitByDisty
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                ECI vs IT
              </button>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekly_trend} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 12, fill: '#475569', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    trendMetric === 'revenue' ? formatCompactCurrency(v) : formatNumber(v)
                  }
                  width={56}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    trendMetric === 'revenue' ? formatCurrencyExact(value) : `${formatNumber(value)} units`,
                    name,
                  ]}
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.1)',
                    fontSize: 12,
                  }}
                />
                {splitByDisty ? (
                  <>
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey={trendMetric === 'revenue' ? 'eci_revenue' : 'eci_qty'}
                      name="ECI"
                      stackId="a"
                      fill="#0284c7"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={48}
                    />
                    <Bar
                      dataKey={trendMetric === 'revenue' ? 'it_revenue' : 'it_qty'}
                      name="IT"
                      stackId="a"
                      fill="#4f46e5"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </>
                ) : (
                  <Bar
                    dataKey={trendMetric}
                    name={trendMetric === 'revenue' ? 'Total Revenue' : 'Total Units'}
                    fill="#2563eb"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={52}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Distributor Split & Category Mix */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs flex flex-col">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Revenue by Category</h3>
            <p className="text-xs text-slate-500">Click any category bar to filter the workspace</p>
          </div>

          <div className="flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.by_category.slice(0, 8)}
                layout="vertical"
                margin={{ left: 8, right: 16, top: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(v)}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(value: number) => [formatCurrencyExact(value), 'Revenue']}
                  contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar
                  dataKey="revenue"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    if (entry?.category) onSelectCategory(String(entry.category));
                  }}
                >
                  {data.by_category.slice(0, 8).map((entry, idx) => (
                    <Cell key={entry.category} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ECI vs IT Distributor Cards */}
      {data.by_disty.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.by_disty.map((d) => {
            const isEci = d.disty.toUpperCase() === 'ECI';
            return (
              <div
                key={d.disty}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
                        isEci ? 'bg-sky-100 text-sky-800' : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {d.disty}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {d.share_pct}% of revenue
                    </span>
                  </div>
                  <p className="text-xl font-bold text-slate-900 tabular-nums">
                    {formatCurrencyExact(d.revenue)}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatNumber(d.quantity)} units · {d.dealers} dealers · {d.models} models
                  </p>
                </div>
                <div className="w-24">
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isEci ? 'bg-sky-500' : 'bg-indigo-500'}`}
                      style={{ width: `${Math.max(d.share_pct, 4)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-right text-[11px] font-semibold text-slate-500 tabular-nums">
                    {d.line_items} lines
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Top Dealers & Top Models */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Top Dealers */}
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Top Dealers</h3>
              <p className="text-xs text-slate-500">Click any dealer for full sales brief</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('dealers')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.top_dealers.map((dealer, idx) => (
              <button
                key={dealer.dealer_name}
                type="button"
                onClick={() => onSelectDealer(dealer.dealer_name)}
                className="flex w-full items-center justify-between px-5 py-2.5 text-left transition hover:bg-slate-50/90 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600 tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {dealer.dealer_name}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {formatNumber(dealer.quantity)} units · {dealer.models} models · {dealer.categories} cats
                    </p>
                  </div>
                </div>
                <div className="ml-3 shrink-0 text-right tabular-nums">
                  <p className="text-xs font-bold text-slate-900">
                    {formatCurrency(dealer.revenue)}
                  </p>
                  <p className="text-[11px] text-slate-400">{dealer.share_pct}%</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Top Models */}
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Top Models</h3>
              <p className="text-xs text-slate-500">Click any model to see buying dealers</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('models')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.top_models.map((model, idx) => (
              <button
                key={model.model_name}
                type="button"
                onClick={() => onSelectModel(model.model_name)}
                className="flex w-full items-center justify-between px-5 py-2.5 text-left transition hover:bg-slate-50/90 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600 tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {model.model_name}
                      </p>
                      <span className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-semibold ${getCategoryBadgeClass(model.category)}`}>
                        {model.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {formatNumber(model.quantity)} units · {model.dealers} dealers · avg {formatCurrency(model.avg_unit_price)}
                    </p>
                  </div>
                </div>
                <div className="ml-3 shrink-0 text-right tabular-nums">
                  <p className="text-xs font-bold text-slate-900">
                    {formatCurrency(model.revenue)}
                  </p>
                  <p className="text-[11px] text-slate-400">{model.share_pct}%</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
