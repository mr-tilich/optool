import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { ChipsetsView } from './components/ChipsetsView';
import { DashboardView } from './components/DashboardView';
import { DealerDrawer, ModelDrawer } from './components/DetailDrawers';
import { ImportModal } from './components/ImportModal';
import { MultiSelect } from './components/MultiSelect';
import { TamView } from './components/TamView';
import { UpdateModal, type UpdateCheckInfo } from './components/UpdateModal';
import { WorkbenchGrid } from './components/WorkbenchGrid';
import { api } from './lib/api';
import { formatNumber } from './lib/format';
import {
  EMPTY_FILTERS,
  type DashboardData,
  type FilterOptions,
  type SalesFilters,
  type StorageInfo,
  type WorkbenchGroupBy,
  type WorkbenchResponse,
} from './types/sales';

type WorkspaceMode =
  | 'analyze'
  | 'dealer_matrix'
  | 'model_summary'
  | 'chipsets'
  | 'executive'
  | 'weekly'
  | 'tam';

export default function App() {
  const [mode, setMode] = useState<WorkspaceMode>('analyze');
  const [filters, setFilters] = useState<SalesFilters>(EMPTY_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<SalesFilters>(EMPTY_FILTERS);
  const [sumByDealer, setSumByDealer] = useState(false);
  const [sumByModel, setSumByModel] = useState(false);

  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [workbenchData, setWorkbenchData] = useState<WorkbenchResponse | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [appVersion, setAppVersion] = useState('0.0.3');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);

  const [selectedDealer, setSelectedDealer] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);

  // Determine active table grouping
  const activeGroupBy: WorkbenchGroupBy =
    mode === 'dealer_matrix'
      ? 'dealer'
      : mode === 'model_summary'
        ? 'model'
        : mode === 'weekly'
          ? 'weekly'
          : sumByDealer && sumByModel
            ? 'dealer_model'
            : sumByDealer
              ? 'dealer'
              : sumByModel
                ? 'model'
                : 'raw';

  // Debounce text search inputs while keeping dropdown changes instant
  useEffect(() => {
    const textChanged =
      filters.q !== debouncedFilters.q ||
      filters.dealer_q !== debouncedFilters.dealer_q ||
      filters.model_q !== debouncedFilters.model_q ||
      filters.chipset_q !== debouncedFilters.chipset_q;
    const timer = setTimeout(() => {
      setDebouncedFilters(filters);
    }, textChanged ? 160 : 0);
    return () => clearTimeout(timer);
  }, [filters, debouncedFilters.q, debouncedFilters.dealer_q, debouncedFilters.model_q, debouncedFilters.chipset_q]);

  const loadMetadata = useCallback(async () => {
    try {
      const [opts, stor] = await Promise.all([api.getFilters(), api.getStorage()]);
      setFilterOptions(opts);
      setStorageInfo(stor);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Unable to reach local Python backend (127.0.0.1:8765).',
      );
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata, refreshKey]);

  // Silent one-time version & update check on startup
  useEffect(() => {
    let cancelled = false;
    api
      .getVersion()
      .then((v) => {
        if (!cancelled && v.version) setAppVersion(v.version);
      })
      .catch(() => {});
    api
      .checkUpdate()
      .then((u) => {
        if (!cancelled) setUpdateInfo(u);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-retry while Tauri desktop sidecar warms up
  useEffect(() => {
    if (!apiError) return;
    const t = setTimeout(() => {
      loadMetadata();
    }, 1500);
    return () => clearTimeout(t);
  }, [apiError, loadMetadata]);

  // Load Workbench table data for grid modes
  useEffect(() => {
    if (mode === 'executive' || mode === 'chipsets' || mode === 'tam') return;
    let cancelled = false;
    setLoading(true);
    api
      .getWorkbench(debouncedFilters, activeGroupBy)
      .then((res) => {
        if (!cancelled) {
          setWorkbenchData(res);
          setApiError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setApiError(err instanceof Error ? err.message : 'Failed to load sales data.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, debouncedFilters, activeGroupBy, refreshKey]);

  // Load Executive Dashboard data when in executive mode
  useEffect(() => {
    if (mode !== 'executive') return;
    let cancelled = false;
    setLoading(true);
    api
      .getDashboard(debouncedFilters)
      .then((res) => {
        if (!cancelled) {
          setDashboardData(res);
          setApiError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setApiError(err instanceof Error ? err.message : 'Failed to load report.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, debouncedFilters, refreshKey]);

  const handleModeSwitch = (next: WorkspaceMode) => {
    setMode(next);
    if (next !== 'tam' && filters.categories.some((c) => c.toUpperCase() === 'ALL')) {
      setFilters((f) => ({
        ...f,
        categories: f.categories.filter((c) => c.toUpperCase() !== 'ALL'),
      }));
    }
    if (next === 'dealer_matrix') {
      setSumByDealer(true);
      setSumByModel(false);
    } else if (next === 'model_summary') {
      setSumByDealer(false);
      setSumByModel(true);
    } else if (next === 'analyze') {
      setSumByDealer(false);
      setSumByModel(false);
    }
  };

  const handleResetView = () => {
    setFilters({ ...EMPTY_FILTERS });
    setSumByDealer(false);
    setSumByModel(false);
    if (mode !== 'tam') {
      setMode('analyze');
    }
    setResetSignal((s) => s + 1);
  };

  const handleRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  const ribbonButtonClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition cursor-pointer ${
      active
        ? 'border-[#2563eb] bg-[#2563eb] text-white shadow-xs'
        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400'
    }`;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f8fafc] text-slate-900 p-3 gap-2.5 select-none">
      {/* Section 1: Setup & Processing Ribbon */}
      {!fullscreen && (
        <section className="shrink-0">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h1 className="text-xs font-bold text-slate-800">1. Setup &amp; Processing</h1>
            <div className="flex flex-wrap items-center gap-2">
              {storageInfo?.last_file_name || filterOptions?.last_import ? (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Remembered File:{' '}
                  <strong className="font-semibold text-slate-700">
                    {storageInfo?.last_file_name || filterOptions?.last_import?.filename}
                  </strong>
                  {' · '}
                  {formatNumber(filterOptions?.total_rows ?? storageInfo?.sales_count ?? 0)} rows
                  {(storageInfo?.tam_count ?? filterOptions?.tam_count ?? 0) > 0 && (
                    <> · {formatNumber(storageInfo?.tam_count ?? filterOptions?.tam_count ?? 0)} TAM</>
                  )}
                  {filterOptions?.weeks?.length ? ` (${filterOptions.weeks.join(', ')})` : ''}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">No Excel file loaded yet</span>
              )}
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer"
                title={storageInfo ? `Local SQLite DB: ${storageInfo.db_path}` : 'Local SQLite Database'}
              >
                <Database className="h-3 w-3 text-emerald-600" />
                Local DB
              </button>
              <button
                type="button"
                onClick={() => setUpdateOpen(true)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  updateInfo?.update_available
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
                title="Check for app updates"
              >
                <ArrowUpCircle className={`h-3 w-3 ${updateInfo?.update_available ? 'text-amber-600' : 'text-blue-600'}`} />
                {updateInfo?.update_available
                  ? `Update v${updateInfo.latest_version}`
                  : `v${appVersion} · Check Updates`}
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-2xs overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className={ribbonButtonClass(false)}
              >
                1. Load Raw Data
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('analyze')}
                className={ribbonButtonClass(mode === 'analyze')}
              >
                2. Filter &amp; Analyze
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('dealer_matrix')}
                className={ribbonButtonClass(mode === 'dealer_matrix')}
              >
                Dealer Matrix
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('model_summary')}
                className={ribbonButtonClass(mode === 'model_summary')}
              >
                Model Summary
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('chipsets')}
                className={ribbonButtonClass(mode === 'chipsets')}
              >
                Chipset Analysis
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('executive')}
                className={ribbonButtonClass(mode === 'executive')}
              >
                Executive Report
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('weekly')}
                className={ribbonButtonClass(mode === 'weekly')}
              >
                Weekly Report
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('tam')}
                className={ribbonButtonClass(mode === 'tam')}
              >
                Weekly TAM
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                className={ribbonButtonClass(false)}
              >
                <RefreshCw className={`h-3.5 w-3.5 text-blue-600 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Filter Results View (Compact 2-Row Bar) */}
      {!fullscreen && (
        <section className="shrink-0">
          <h2 className="mb-1 text-xs font-bold text-slate-800">2. Filter Results View</h2>
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs space-y-2">
            {/* Row 1: Inline Text Searches + Dropdowns */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="font-medium text-slate-700 whitespace-nowrap">Dealer Name:</span>
                <input
                  type="text"
                  value={filters.dealer_q}
                  onChange={(e) => setFilters((f) => ({ ...f, dealer_q: e.target.value }))}
                  placeholder="Search Dealer..."
                  className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </label>

              <label className="flex items-center gap-1.5">
                <span className="font-medium text-slate-700 whitespace-nowrap">Model Name:</span>
                <input
                  type="text"
                  value={filters.model_q}
                  onChange={(e) => setFilters((f) => ({ ...f, model_q: e.target.value }))}
                  placeholder="Search Model..."
                  className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </label>

              <label className="flex items-center gap-1.5">
                <span className="font-medium text-slate-700 whitespace-nowrap">Chipset/GPU:</span>
                <input
                  type="text"
                  value={filters.chipset_q}
                  onChange={(e) => setFilters((f) => ({ ...f, chipset_q: e.target.value }))}
                  placeholder="Search GPU..."
                  className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                />
              </label>

              <MultiSelect
                label="Category"
                options={
                  mode === 'tam'
                    ? ['ALL', ...(filterOptions?.categories ?? []).filter((c) => c.toUpperCase() !== 'ALL')]
                    : (filterOptions?.categories ?? [])
                }
                selected={filters.categories}
                onChange={(categories) => setFilters((f) => ({ ...f, categories }))}
                searchable
                minWidthClass="min-w-[96px]"
              />

              <MultiSelect
                label="Disty"
                options={filterOptions?.disties ?? []}
                selected={filters.disties}
                onChange={(disties) => setFilters((f) => ({ ...f, disties }))}
                minWidthClass="min-w-[74px]"
              />

              <MultiSelect
                label="Week"
                options={filterOptions?.weeks ?? []}
                selected={filters.weeks}
                onChange={(weeks) => setFilters((f) => ({ ...f, weeks }))}
                minWidthClass="min-w-[80px]"
              />

              <MultiSelect
                label="Month"
                options={filterOptions?.months ?? []}
                selected={filters.months}
                onChange={(months) => setFilters((f) => ({ ...f, months }))}
                minWidthClass="min-w-[78px]"
              />
            </div>

            {/* Row 2: Reset, Group Checkboxes, Export Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-xs">
              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                Reset View
              </button>

              <label className="inline-flex items-center gap-1.5 px-1.5 py-1 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sumByDealer}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSumByDealer(checked);
                    if (mode !== 'analyze') setMode('analyze');
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                Sum by Dealer
              </label>

              <label className="inline-flex items-center gap-1.5 px-1.5 py-1 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sumByModel}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSumByModel(checked);
                    if (mode !== 'analyze') setMode('analyze');
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                Sum by Model
              </label>

              <div className="h-4 w-px bg-slate-200 hidden sm:block" />

              <a
                href={
                  mode === 'tam'
                    ? api.exportTamUrl('xlsx', debouncedFilters)
                    : api.exportUrl('xlsx', debouncedFilters)
                }
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-800 hover:bg-slate-50 transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Export to Excel
              </a>

              <a
                href={
                  mode === 'tam'
                    ? api.exportTamUrl('csv', debouncedFilters)
                    : api.exportUrl('csv', debouncedFilters)
                }
                download
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 py-1.5 font-semibold text-white shadow-2xs hover:bg-blue-700 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Backend connection banner if offline */}
      {apiError && (
        <div className="shrink-0 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Connecting to local Python database ({apiError})...</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-1 font-semibold hover:bg-amber-200 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {/* Section 3: Analysis Results (Full-width remaining height) */}
      <main className="flex flex-1 flex-col min-h-0">
        {mode === 'executive' ? (
          <div className="flex-1 overflow-y-auto pr-0.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-800">
                3. Executive Report <span className="font-normal text-slate-500">(Click any dealer, model, or category to drill down)</span>
              </h2>
            </div>
            <DashboardView
              data={dashboardData}
              loading={loading}
              onSelectDealer={(d) => {
                setSelectedModel(null);
                setSelectedDealer(d);
              }}
              onSelectModel={(m) => {
                setSelectedDealer(null);
                setSelectedModel(m);
              }}
              onSelectCategory={(cat) =>
                setFilters((f) => ({
                  ...f,
                  categories: f.categories.includes(cat)
                    ? f.categories.filter((c) => c !== cat)
                    : [...f.categories, cat],
                }))
              }
              onNavigateTab={(tab) =>
                handleModeSwitch(tab === 'dealers' ? 'dealer_matrix' : 'model_summary')
              }
            />
          </div>
        ) : mode === 'chipsets' ? (
          <div className="flex-1 overflow-y-auto pr-0.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-800">
                3. Chipset &amp; VGA Analysis
              </h2>
            </div>
            <ChipsetsView
              filters={debouncedFilters}
              refreshKey={refreshKey}
              onSelectDealer={(d) => {
                setSelectedModel(null);
                setSelectedDealer(d);
              }}
              onSelectModel={(m) => {
                setSelectedDealer(null);
                setSelectedModel(m);
              }}
            />
          </div>
        ) : mode === 'tam' ? (
          <TamView
            filters={debouncedFilters}
            filterOptions={filterOptions}
            storageInfo={storageInfo}
            refreshKey={refreshKey}
            onDataChanged={handleRefresh}
          />
        ) : (
          <WorkbenchGrid
            data={workbenchData}
            loading={loading}
            groupBy={activeGroupBy}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            onRefresh={handleRefresh}
            onFilterDealer={(dealer) => setFilters((f) => ({ ...f, dealer_q: dealer }))}
            onFilterModel={(model) => setFilters((f) => ({ ...f, model_q: model }))}
            onFilterCategory={(cat) => setFilters((f) => ({ ...f, categories: [cat] }))}
            onSelectDealer={(d) => {
              setSelectedModel(null);
              setSelectedDealer(d);
            }}
            onSelectModel={(m) => {
              setSelectedDealer(null);
              setSelectedModel(m);
            }}
            onOpenImport={() => setImportOpen(true)}
            totalDbRows={filterOptions?.total_rows ?? 0}
            resetSignal={resetSignal}
          />
        )}
      </main>

      {/* Modals & Drill-down Drawers */}
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleRefresh}
      />

      <UpdateModal
        open={updateOpen}
        onClose={() => setUpdateOpen(false)}
        initialInfo={updateInfo}
        onInfoUpdated={(info) => setUpdateInfo(info)}
      />

      <DealerDrawer
        dealerName={selectedDealer}
        filters={debouncedFilters}
        onClose={() => setSelectedDealer(null)}
        onSelectModel={(m) => {
          setSelectedDealer(null);
          setSelectedModel(m);
        }}
      />

      <ModelDrawer
        modelName={selectedModel}
        filters={debouncedFilters}
        onClose={() => setSelectedModel(null)}
        onSelectDealer={(d) => {
          setSelectedModel(null);
          setSelectedDealer(d);
        }}
      />
    </div>
  );
}
