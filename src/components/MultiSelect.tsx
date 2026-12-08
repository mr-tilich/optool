import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

interface MultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchable?: boolean;
  minWidthClass?: string;
}

export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  searchable = false,
  minWidthClass = 'min-w-[84px]',
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const filtered =
    searchable && query.trim()
      ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
      : options;

  const toggle = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const allSelected = options.length > 0 && selected.length === options.length;
  const isFiltered = selected.length > 0 && !allSelected;

  const displayText =
    selected.length === 0 || allSelected
      ? 'All'
      : selected.length === 1
        ? selected[0]
        : `${selected[0]} +${selected.length - 1}`;

  return (
    <div ref={ref} className="relative inline-flex items-center gap-1.5">
      <span className="font-medium text-slate-700 whitespace-nowrap">{label}:</span>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={selected.length > 0 ? selected.join(', ') : `All ${label}`}
        className={`inline-flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition cursor-pointer ${minWidthClass} ${
          isFiltered
            ? 'border-blue-400 bg-blue-50/80 font-semibold text-blue-700 hover:bg-blue-100/70'
            : 'border-slate-300 bg-white font-medium text-slate-800 hover:border-slate-400 hover:bg-slate-50'
        }`}
      >
        <span className="max-w-[115px] truncate">{displayText}</span>
        {isFiltered ? (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                onChange([]);
              }
            }}
            className="rounded-full p-0.5 hover:bg-blue-200/80"
            title={`Clear ${label}`}
          >
            <X className="h-3 w-3" />
          </span>
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
          {/* Quick Select All / Clear */}
          <div className="flex items-center justify-between border-b border-slate-100 px-2 pb-1.5 mb-1">
            <button
              type="button"
              onClick={() => onChange([...options])}
              className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>

          {searchable && options.length > 6 && (
            <div className="px-1 pb-1.5">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${label.toLowerCase()}...`}
                className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                autoFocus
              />
            </div>
          )}

          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-xs text-slate-400">
                No matches
              </div>
            ) : (
              filtered.map((opt) => {
                const checked = selected.includes(opt);
                return (
                  <label
                    key={opt}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition cursor-pointer ${
                      checked
                        ? 'bg-blue-50/80 font-semibold text-blue-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(opt)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="truncate">{opt}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
