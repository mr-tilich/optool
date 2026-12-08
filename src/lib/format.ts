export function formatCurrency(value: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}

export function formatCurrencyExact(value: number): string {
  return formatCurrency(value, 2);
}

export function formatCompactCurrency(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${(value / 1_000).toFixed(1)}K`;
  }
  return formatCurrency(value, 0);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(value || 0);
}

const CATEGORY_COLORS: Record<string, string> = {
  LCD: 'bg-blue-50 text-blue-700 border-blue-200',
  VGA: 'bg-violet-50 text-violet-700 border-violet-200',
  MB: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MP: 'bg-amber-50 text-amber-700 border-amber-200',
  YH: 'bg-rose-50 text-rose-700 border-rose-200',
  DC: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  'SSD HDD': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  RC: 'bg-orange-50 text-orange-700 border-orange-200',
  WL: 'bg-teal-50 text-teal-700 border-teal-200',
  YE: 'bg-pink-50 text-pink-700 border-pink-200',
  'Ext ODD': 'bg-slate-100 text-slate-700 border-slate-200',
};

export function getCategoryBadgeClass(category: string): string {
  return CATEGORY_COLORS[category] || 'bg-slate-100 text-slate-700 border-slate-200';
}

export function getDistyBadgeClass(disty: string): string {
  const upper = (disty || '').toUpperCase();
  if (upper === 'ECI') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (upper === 'IT') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}
