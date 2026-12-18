import type {
  ChipsetData,
  DashboardData,
  DealerDetail,
  DealerRow,
  FilterOptions,
  ImportRecord,
  ImportResponse,
  ModelDetail,
  ModelRow,
  RecordsResponse,
  SalesFilters,
  StorageInfo,
  TamEntryInput,
  TamResponse,
  WorkbenchGroupBy,
  WorkbenchResponse,
} from '../types/sales';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function getApiBase(): string {
  if (import.meta.env.VITE_API_BASE) {
    return import.meta.env.VITE_API_BASE as string;
  }
  if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
    return 'http://127.0.0.1:8765';
  }
  return '';
}

function buildFilterParams(
  filters: SalesFilters,
  extra?: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.dealer_q.trim()) params.set('dealer_q', filters.dealer_q.trim());
  if (filters.model_q.trim()) params.set('model_q', filters.model_q.trim());
  if (filters.chipset_q.trim()) params.set('chipset_q', filters.chipset_q.trim());
  if (filters.weeks.length) params.set('weeks', filters.weeks.join(','));
  if (filters.months.length) params.set('months', filters.months.join(','));
  if (filters.disties.length) params.set('disties', filters.disties.join(','));
  if (filters.categories.length) params.set('categories', filters.categories.join(','));
  if (filters.chipsets.length) params.set('chipsets', filters.chipsets.join(','));
  if (filters.chip_brands.length) params.set('chip_brands', filters.chip_brands.join(','));
  if (filters.date_from) params.set('date_from', filters.date_from);
  if (filters.date_to) params.set('date_to', filters.date_to);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== '') params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    fetchJson<{ status: string; row_count: number; last_import: ImportRecord | null }>(
      '/api/health',
    ),

  getFilters: () => fetchJson<FilterOptions>('/api/filters'),

  getDashboard: (filters: SalesFilters) =>
    fetchJson<DashboardData>(`/api/dashboard${buildFilterParams(filters)}`),

  getDealers: (filters: SalesFilters, sortBy = 'revenue', sortDir = 'desc') =>
    fetchJson<{ total_revenue: number; count: number; items: DealerRow[] }>(
      `/api/dealers${buildFilterParams(filters, { sort_by: sortBy, sort_dir: sortDir })}`,
    ),

  getDealerDetail: (dealerName: string, filters: SalesFilters) =>
    fetchJson<DealerDetail>(
      `/api/dealers/${encodeURIComponent(dealerName)}${buildFilterParams(filters)}`,
    ),

  getModels: (filters: SalesFilters, sortBy = 'revenue', sortDir = 'desc') =>
    fetchJson<{ total_revenue: number; count: number; items: ModelRow[] }>(
      `/api/models${buildFilterParams(filters, { sort_by: sortBy, sort_dir: sortDir })}`,
    ),

  getModelDetail: (modelName: string, filters: SalesFilters) =>
    fetchJson<ModelDetail>(
      `/api/models/${encodeURIComponent(modelName)}${buildFilterParams(filters)}`,
    ),

  getChipsets: (filters: SalesFilters) =>
    fetchJson<ChipsetData>(`/api/chipsets${buildFilterParams(filters)}`),

  getWorkbench: (filters: SalesFilters, groupBy: WorkbenchGroupBy = 'raw') =>
    fetchJson<WorkbenchResponse>(
      `/api/workbench${buildFilterParams(filters, { group_by: groupBy })}`,
    ),

  getRecords: (
    filters: SalesFilters,
    opts: { sortBy?: string; sortDir?: string; limit?: number; offset?: number } = {},
  ) =>
    fetchJson<RecordsResponse>(
      `/api/records${buildFilterParams(filters, {
        sort_by: opts.sortBy ?? 'invoice_date',
        sort_dir: opts.sortDir ?? 'desc',
        limit: opts.limit ?? 50,
        offset: opts.offset ?? 0,
      })}`,
    ),

  getImports: () => fetchJson<{ items: ImportRecord[] }>('/api/imports'),

  importExcel: async (
    file: File,
    mode: 'merge' | 'replace' = 'merge',
    sheetName = 'All Disti',
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('mode', mode);
    form.append('sheet_name', sheetName);

    const res = await fetch(`${getApiBase()}/api/import`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      let msg = `Import failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.detail) msg = String(err.detail);
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<ImportResponse>;
  },

  getStorage: () => fetchJson<StorageInfo>('/api/storage'),

  openDataFolder: async () => {
    const res = await fetch(`${getApiBase()}/api/storage/open-folder`, {
      method: 'POST',
    });
    if (!res.ok) {
      throw new Error(`Could not open folder (${res.status})`);
    }
    return res.json() as Promise<{ opened: boolean; db_dir: string; db_path: string }>;
  },

  backupDbUrl: () => `${getApiBase()}/api/storage/backup`,

  restoreDb: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${getApiBase()}/api/storage/restore`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      let msg = `Restore failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.detail) msg = String(err.detail);
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<{ restored: boolean; storage: StorageInfo }>;
  },

  exportUrl: (format: 'csv' | 'xlsx', filters: SalesFilters) =>
    `${getApiBase()}/api/export/${format}${buildFilterParams(filters)}`,

  getTam: (filters: SalesFilters) =>
    fetchJson<TamResponse>(`/api/tam${buildFilterParams(filters)}`),

  saveTam: async (entry: TamEntryInput | { items: TamEntryInput[] }) => {
    const res = await fetch(`${getApiBase()}/api/tam`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) {
      let msg = `Save TAM failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.detail) msg = String(err.detail);
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<{ saved: unknown[]; count: number }>;
  },

  deleteTam: async (tamId: number) => {
    const res = await fetch(`${getApiBase()}/api/tam/${tamId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      let msg = `Delete failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.detail) msg = String(err.detail);
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<{ deleted: boolean; id: number }>;
  },

  exportTamUrl: (format: 'csv' | 'xlsx', filters: SalesFilters) =>
    `${getApiBase()}/api/tam/export${buildFilterParams(filters, { format })}`,

  getVersion: () =>
    fetchJson<{ version: string; repo: string; db_path: string }>('/api/version'),

  checkUpdate: () =>
    fetchJson<{
      current_version: string;
      latest_version: string;
      tag_name?: string;
      update_available: boolean;
      release_notes: string;
      published_at?: string;
      download_url: string;
      asset_name: string;
      asset_size: number;
      release_url: string;
    }>('/api/update/check'),

  startUpdateDownload: async (downloadUrl: string, assetName: string) => {
    const res = await fetch(`${getApiBase()}/api/update/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ download_url: downloadUrl, asset_name: assetName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail || `Download failed (${res.status})`);
    }
    return res.json() as Promise<UpdateDownloadStatus>;
  },

  getUpdateStatus: () => fetchJson<UpdateDownloadStatus>('/api/update/status'),

  installUpdate: async () => {
    const res = await fetch(`${getApiBase()}/api/update/install`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail || `Install failed (${res.status})`);
    }
    return res.json() as Promise<{ launched: boolean; installer_path: string }>;
  },
};

export interface UpdateDownloadStatus {
  status: 'idle' | 'downloading' | 'ready' | 'error';
  percent: number;
  downloaded_bytes: number;
  total_bytes: number;
  asset_name: string;
  installer_path: string;
  error: string;
}
