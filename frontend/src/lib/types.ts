// Hand-written mirrors of backend/models/schemas.py — keep in sync with every Pydantic change.

export interface Dataset {
  id: string;
  name: string;
  source: string;
  filename: string | null;
  status: string;
  row_count: number;
  total_spend: number;
  total_co2e_kg: number;
  date_min: string | null;
  date_max: string | null;
  created_at: string;
  error: string | null;
}

export interface DatasetList {
  items: Dataset[];
  active_id: string | null;
}

export interface RowError {
  row: number;
  reason: string;
}

export interface Job {
  id: string;
  kind: string;
  status: "queued" | "running" | "done" | "failed" | string;
  stage: string;
  progress: number;
  dataset_id: string;
  rows_total: number;
  rows_ok: number;
  rows_bad: number;
  errors: RowError[];
  mapping: Record<string, string>;
  message: string | null;
}

export interface NamedAgg {
  name: string;
  spend: number;
  co2e_kg: number;
  share: number;
  cumulative_share: number | null;
  category: string | null;
}

export interface MonthPoint {
  month: string;
  spend: number;
  co2e_kg: number;
}

export interface Dashboard {
  total_spend: number;
  total_co2e_kg: number;
  transaction_count: number;
  vendor_count: number;
  latest_month: string | null;
  latest_month_spend: number;
  mom_change_pct: number | null;
  carbon_intensity_per_1k: number;
  cost_per_employee: number;
  monthly_cost_per_employee: number;
  employees: number;
  open_anomalies: number;
  high_risk_anomalies: number;
  amount_at_stake: number;
  savings_target: number;
  savings_achieved: number;
  by_month: MonthPoint[];
  by_category: NamedAgg[];
  by_department: NamedAgg[];
  by_scope: NamedAgg[];
  top_vendors: NamedAgg[];
}

export interface FilterOptions {
  categories: string[];
  departments: string[];
  vendors: string[];
  date_min: string | null;
  date_max: string | null;
}

export interface Transaction {
  txn_id: string;
  date: string;
  vendor: string;
  category: string;
  department: string;
  amount: number;
  description: string | null;
  invoice_no: string | null;
  co2e_kg: number;
  scope: string | null;
  travel_mode: string | null;
  distance_km: number | null;
  seats_purchased: number | null;
  seats_used: number | null;
}

export interface TransactionPage {
  items: Transaction[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface Anomaly {
  id: string;
  dataset_id: string;
  type: string;
  title: string;
  vendor: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low" | string;
  amount_at_stake: number;
  co2e_kg: number;
  formula: string;
  inputs: Record<string, string | number>;
  evidence: string[];
  status: string;
  ai_explanation: string | null;
  detected_at: string;
}

export interface ScenarioParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit: string;
}

export interface ScenarioOptionDef {
  key: string;
  name: string;
  description: string;
  params: ScenarioParam[];
  risks: string[];
  formula: string;
}

export interface ScenarioBaseline {
  label: string;
  spend: number;
  co2e_kg: number;
  count: number;
  extra: Record<string, number>;
}

export interface ScenarioTemplate {
  id: string;
  title: string;
  issue: string;
  baseline: ScenarioBaseline;
  option_a: ScenarioOptionDef;
  option_b: ScenarioOptionDef;
}

export interface OptionResult {
  annual_savings: number;
  carbon_reduction_kg: number;
  implementation_cost: number;
  payback_months: number | null;
  net_3yr: number;
  best: number;
  expected: number;
  worst: number;
  score: number;
}

export interface ScenarioResult {
  template_id: string;
  a: OptionResult;
  b: OptionResult;
  recommended: "a" | "b";
  score_formula: string;
}

export interface Roadmap {
  day_30: string;
  day_60: string;
  day_90: string;
}

export type RecStatus = "pending" | "approved" | "rejected";
export type RecStage = "planned" | "in_progress" | "done";

export interface Recommendation {
  id: string;
  title: string;
  source: string;
  source_ref: string;
  summary: string;
  business_case: string;
  roadmap: Roadmap;
  target_savings: number;
  carbon_reduction_kg: number;
  status: RecStatus;
  label: "ai_drafted" | "human_edited";
  ai_generated: boolean;
  stage: RecStage;
  achieved_savings: number;
  reviewer: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface DraftRequest {
  template_id?: string;
  option?: "a" | "b";
  params_a?: Record<string, number>;
  params_b?: Record<string, number>;
  anomaly_id?: string;
}

export interface RecommendationEdit {
  title: string;
  summary: string;
  business_case: string;
  roadmap: Roadmap;
  target_savings: number;
  editor: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entity_id: string;
  actor: string;
  detail: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface CapstoneSection {
  key: string;
  title: string;
  text: string;
  words: number;
}

export interface CapstonePack {
  sections: CapstoneSection[];
  stats: Record<string, number>;
}

// Mirrors backend/models/schemas.py Member / UserList / RoleIn
export type Role = "admin" | "member";

export interface Member {
  user_id: string;
  email: string;
  name: string;
  role: Role | string;
  created_at: string | null;
}

export interface UserList {
  roles: string[];
  users: Member[];
}

export interface RoleIn {
  role: string;
}

// Mirrors backend/models/schemas.py Gateway / BillingStatus / BillingOrder / BillingVerifyIn /
// BillingCheckoutIn / BillingCheckout / BillingConfirmIn / PaymentRecord
export type GatewayId = "razorpay" | "cashfree" | "stripe" | "paypal" | "square";

export interface Gateway {
  id: GatewayId;
  name: string;
  currency: string;
  price: number;
  methods: string;
  configured: boolean;
  test_mode: boolean;
}

export interface BillingStatus {
  plan: "free" | "pro" | string;
  is_pro: boolean;
  unlocked_at: string | null;
  unlocked_by: string | null;
  plan_name: string;
  price: number;
  currency: string;
  features: string[];
  payments_configured: boolean;
  test_mode: boolean;
  gateways: Gateway[];
}

export interface BillingCheckoutIn {
  provider: GatewayId;
  origin_url: string;
}

export interface BillingCheckout {
  provider: GatewayId;
  ref: string;
  redirect_url: string | null;
  cashfree_session_id: string | null;
  cashfree_mode: "sandbox" | "production" | null;
}

export interface BillingConfirmIn {
  provider: GatewayId;
  ref: string;
}

export interface BillingOrder {
  order_id: string;
  amount: number; // paise
  currency: string;
  key_id: string;
  name: string;
  prefill_name: string;
  prefill_email: string;
}

export interface BillingVerifyIn {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface PaymentRecord {
  order_id: string;
  provider: GatewayId | string;
  amount: number;
  currency: string;
  status: "paid" | "failed" | "created" | string;
  user_name: string;
  method: string | null;
  created_at: string;
  paid_at: string | null;
}
