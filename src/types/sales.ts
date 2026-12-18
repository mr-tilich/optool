export interface SalesFilters {
  q: string;
  dealer_q: string;
  model_q: string;
  chipset_q: string;
  weeks: string[];
  months: string[];
  disties: string[];
  categories: string[];
  chipsets: string[];
  chip_brands: string[];
  date_from: string;
  date_to: string;
}

export const EMPTY_FILTERS: SalesFilters = {
  q: '',
  dealer_q: '',
  model_q: '',
  chipset_q: '',
  weeks: [],
  months: [],
  disties: [],
  categories: [],
  chipsets: [],
  chip_brands: [],
  date_from: '',
  date_to: '',
};

export interface ImportRecord {
  id: number;
  filename: string;
  sheet_name: string;
  mode: 'merge' | 'replace' | 'append';
  row_count: number;
  skipped_count: number;
  duplicate_count?: number;
  total_qty: number;
  total_revenue: number;
  weeks_covered: string;
  file_path?: string;
  imported_at: string;
}

export interface ImportResponse {
  import: ImportRecord;
  added_count: number;
  duplicate_count: number;
  skipped_count: number;
  parsed_count: number;
  warnings: string[];
  total_db_rows: number;
}

export interface StorageInfo {
  db_path: string;
  db_dir: string;
  db_size_bytes: number;
  sales_count: number;
  tam_count: number;
  import_count: number;
  last_file_name: string;
  last_sheet_name: string;
  last_import_mode: string;
  last_import_weeks: string;
  last_import_at: string;
}

export interface FilterOptions {
  weeks: string[];
  months: string[];
  disties: string[];
  categories: string[];
  chipsets: string[];
  chip_brands: string[];
  total_rows: number;
  tam_count?: number;
  date_min: string | null;
  date_max: string | null;
  last_import: ImportRecord | null;
}

export interface DashboardKPIs {
  line_items: number;
  total_revenue: number;
  total_qty: number;
  active_dealers: number;
  unique_models: number;
  active_categories: number;
  invoice_count: number;
  avg_unit_price: number;
  avg_order_value: number;
  eci_revenue: number;
  it_revenue: number;
  eci_qty: number;
  it_qty: number;
}

export interface WeeklyPoint {
  week: string;
  week_num: number;
  revenue: number;
  quantity: number;
  dealers: number;
  line_items: number;
  eci_revenue: number;
  it_revenue: number;
  eci_qty: number;
  it_qty: number;
}

export interface CategoryItem {
  category: string;
  revenue: number;
  quantity: number;
  dealers: number;
  models: number;
  eci_revenue: number;
  it_revenue: number;
  share_pct: number;
}

export interface DistyItem {
  disty: string;
  revenue: number;
  quantity: number;
  dealers: number;
  models: number;
  line_items: number;
  share_pct: number;
}

export interface TopDealer {
  dealer_name: string;
  revenue: number;
  quantity: number;
  categories: number;
  models: number;
  eci_revenue: number;
  it_revenue: number;
  share_pct: number;
}

export interface TopModel {
  model_name: string;
  category: string;
  chipset: string;
  revenue: number;
  quantity: number;
  dealers: number;
  avg_unit_price: number;
  share_pct: number;
}

export interface DashboardData {
  kpis: DashboardKPIs;
  weekly_trend: WeeklyPoint[];
  monthly_trend: Array<{
    month: string;
    month_num: number;
    revenue: number;
    quantity: number;
    dealers: number;
    eci_revenue: number;
    it_revenue: number;
  }>;
  by_category: CategoryItem[];
  by_disty: DistyItem[];
  top_dealers: TopDealer[];
  top_models: TopModel[];
}

export interface DealerRow {
  rank: number;
  dealer_name: string;
  revenue: number;
  quantity: number;
  share_pct: number;
  line_items: number;
  invoices: number;
  models_count: number;
  categories_count: number;
  active_weeks: number;
  disties: string[];
  top_category: string;
  eci_revenue: number;
  it_revenue: number;
  last_invoice_date: string;
}

export interface DealerDetail {
  dealer_name: string;
  summary: {
    line_items: number;
    total_revenue: number;
    total_qty: number;
    unique_models: number;
    categories_count: number;
    invoice_count: number;
    active_weeks: number;
    first_invoice_date: string | null;
    last_invoice_date: string | null;
    eci_revenue: number;
    it_revenue: number;
  };
  by_category: Array<{
    category: string;
    revenue: number;
    quantity: number;
    models: number;
    share_pct: number;
  }>;
  weekly_trend: Array<{
    week: string;
    revenue: number;
    quantity: number;
  }>;
  models: Array<{
    model_name: string;
    category: string;
    chipset: string;
    quantity: number;
    revenue: number;
    avg_unit_price: number;
    disties: string;
    last_invoice_date: string;
  }>;
  invoices: Array<{
    id: number;
    week: string;
    disty: string;
    month: string;
    invoice_date: string;
    invoice_no: string;
    model_name: string;
    category: string;
    quantity: number;
    unit_price: number;
    revenue: number;
    chipset: string;
  }>;
}

export interface ModelRow {
  rank: number;
  model_name: string;
  category: string;
  chipset: string;
  chip_brand: string;
  revenue: number;
  quantity: number;
  share_pct: number;
  avg_unit_price: number;
  min_unit_price: number;
  max_unit_price: number;
  dealers_count: number;
  active_weeks: number;
  eci_qty: number;
  it_qty: number;
  eci_revenue: number;
  it_revenue: number;
}

export interface ModelDetail {
  model_name: string;
  summary: {
    category: string;
    chipset: string;
    chip_brand: string;
    line_items: number;
    total_revenue: number;
    total_qty: number;
    avg_unit_price: number;
    min_unit_price: number;
    max_unit_price: number;
    dealers_count: number;
    eci_revenue: number;
    it_revenue: number;
  };
  weekly_trend: Array<{
    week: string;
    revenue: number;
    quantity: number;
  }>;
  dealers: Array<{
    dealer_name: string;
    quantity: number;
    revenue: number;
    avg_unit_price: number;
    disties: string;
    last_invoice_date: string;
  }>;
}

export interface ChipsetData {
  summary: {
    line_items: number;
    total_revenue: number;
    total_qty: number;
    chipset_count: number;
    model_count: number;
    dealer_count: number;
  };
  by_chipset: Array<{
    chipset: string;
    chip_brand: string;
    revenue: number;
    quantity: number;
    models_count: number;
    dealers_count: number;
    avg_unit_price: number;
    eci_qty: number;
    it_qty: number;
    share_pct: number;
  }>;
  by_brand: Array<{
    chip_brand: string;
    revenue: number;
    quantity: number;
    chipsets: number;
  }>;
  models: Array<{
    model_name: string;
    chipset: string;
    chip_brand: string;
    category: string;
    quantity: number;
    revenue: number;
    avg_unit_price: number;
    dealers_count: number;
  }>;
  dealers: Array<{
    dealer_name: string;
    chipsets: string;
    quantity: number;
    revenue: number;
  }>;
}

export interface SalesRecord {
  id: number;
  week: string;
  disty: string;
  month: string;
  invoice_date: string;
  invoice_no: string;
  dealer_name: string;
  dealer_raw: string;
  model_name: string;
  model_raw: string;
  category: string;
  quantity: number;
  unit_price: number;
  revenue: number;
  chipset: string;
  chip_brand: string;
}

export interface RecordsResponse {
  total: number;
  total_qty: number;
  total_revenue: number;
  limit: number;
  offset: number;
  items: SalesRecord[];
}

export type WorkbenchGroupBy = 'raw' | 'dealer' | 'model' | 'dealer_model' | 'weekly';

export interface WorkbenchTotals {
  row_count: number;
  quantity: number;
  revenue: number;
  avg_unit_price: number;
  eci_qty: number;
  it_qty: number;
  eci_revenue: number;
  it_revenue: number;
  week_qty: Record<string, number>;
  week_rev: Record<string, number>;
}

export interface WorkbenchRow {
  id?: number;
  week?: string;
  disty?: string;
  disties?: string;
  month?: string;
  invoice_date?: string;
  invoice_no?: string;
  dealer_name?: string;
  model_name?: string;
  category?: string;
  chipset?: string;
  chip_brand?: string;
  quantity: number;
  unit_price?: number;
  avg_unit_price?: number;
  revenue: number;
  share_pct?: number;
  line_items?: number;
  invoices?: number;
  dealers_count?: number;
  models_count?: number;
  categories_count?: number;
  eci_qty?: number;
  it_qty?: number;
  eci_revenue?: number;
  it_revenue?: number;
  last_invoice_date?: string;
  week_qty?: Record<string, number>;
  week_rev?: Record<string, number>;
}

export interface WorkbenchResponse {
  group_by: WorkbenchGroupBy;
  weeks: string[];
  totals: WorkbenchTotals;
  items: WorkbenchRow[];
}

export interface TamItem {
  id: number;
  week: string;
  month: string;
  category: string;
  tam_qty: number;
  asus_qty: number;
  asus_revenue: number;
  market_share_pct: number;
  gap: number;
  notes: string;
  updated_at: string;
}

export interface TamTotals {
  row_count: number;
  total_tam: number;
  asus_qty: number;
  asus_revenue: number;
  market_share_pct: number;
  gap: number;
}

export interface TamResponse {
  totals: TamTotals;
  items: TamItem[];
}

export interface TamEntryInput {
  week: string;
  month: string;
  category: string;
  tam_qty: number;
  notes: string;
}
