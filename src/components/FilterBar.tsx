import { useEffect, useRef } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { EMPTY_FILTERS, type FilterOptions, type SalesFilters } from '../types/sales';
import { MultiSelect } from './MultiSelect';

interface FilterBarProps {
  filters: SalesFilters;
  options: FilterOptions | null;
  onChange: (next: SalesFilters) => void;
}

export function FilterBar({ filters, options, onChange }: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleDisty = (disty: string) => {
    const exists = filters.disties.includes(disty);
    onChange({
      ...filters,
      disties: exists
        ? filters.disties.filter((d) => d !== disty)
        : [...filters.disties, disty],
    });
  };

  const activeCount =
    (filters.q.trim() ? 1 : 0) +
    filters.weeks.length +
    filters.months.length +
    filters.disties.length +
    filters.categories.length +
    filters.chipsets.length +
    filters.chip_brands.length +
    (filters.date_from ? 1 : 0) +
    (filters.date_to ? 1 : 0);

  return (
    <div className="border-b border-slate-200/90 bg-white/95 backdrop-blur px-6 py-3 sticky top-0 z-30">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Global instant search */}
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            placeholder="Search dealer, model, invoice, chipset...  (/)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15"
          />
          {filters.q && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, q: '' })}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Quick Disty Toggle Pills */}
        {options && options.disties.length > 0 && (
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {options.disties.map((disty) => {
              const active = filters.disties.includes(disty);
              return (
                <button
                  key={disty}
                  type="button"
                  onClick={() => toggleDisty(disty)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? disty.toUpperCase() === 'ECI'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {disty}
                </button>
              );
            })}
          </div>
        )}

        <div className="h-5 w-px bg-slate-200 hidden sm:block" />

        {/* Multi-select filter dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400 hidden md:block" />
          <MultiSelect
            label="Week"
            options={options?.weeks ?? []}
            selected={filters.weeks}
            onChange={(weeks) => onChange({ ...filters, weeks })}
          />
          <MultiSelect
            label="Month"
            options={options?.months ?? []}
            selected={filters.months}
            onChange={(months) => onChange({ ...filters, months })}
          />
          <MultiSelect
            label="Category"
            options={options?.categories ?? []}
            selected={filters.categories}
            onChange={(categories) => onChange({ ...filters, categories })}
            searchable
          />
          {(options?.chipsets.length ?? 0) > 0 && (
            <MultiSelect
              label="Chipset"
              options={options?.chipsets ?? []}
              selected={filters.chipsets}
              onChange={(chipsets) => onChange({ ...filters, chipsets })}
            />
          )}
        </div>

        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => onChange({ ...EMPTY_FILTERS })}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset ({activeCount})
          </button>
        )}
      </div>
    </div>
  );
}
