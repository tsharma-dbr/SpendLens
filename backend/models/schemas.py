"""Pydantic v2 request/response models. Each one has a hand-written twin in frontend/src/lib/types.ts."""

from typing import Literal

from pydantic import BaseModel, Field


class Dataset(BaseModel):
    id: str
    name: str
    source: str
    filename: str | None = None
    status: str
    row_count: int = 0
    total_spend: float = 0
    total_co2e_kg: float = 0
    date_min: str | None = None
    date_max: str | None = None
    created_at: str
    error: str | None = None


class DatasetList(BaseModel):
    items: list[Dataset]
    active_id: str | None


class RowError(BaseModel):
    row: int
    reason: str


class Job(BaseModel):
    id: str
    kind: str
    status: str
    stage: str = ""
    progress: int = 0
    dataset_id: str
    rows_total: int = 0
    rows_ok: int = 0
    rows_bad: int = 0
    errors: list[RowError] = []
    mapping: dict[str, str] = {}
    message: str | None = None


class SampleRequest(BaseModel):
    rows: int = Field(50_000, ge=1_000, le=250_000)
    name: str | None = None


class ActiveRequest(BaseModel):
    dataset_id: str


class NamedAgg(BaseModel):
    name: str
    spend: float
    co2e_kg: float
    share: float
    cumulative_share: float | None = None
    category: str | None = None


class MonthPoint(BaseModel):
    month: str
    spend: float
    co2e_kg: float


class Dashboard(BaseModel):
    total_spend: float
    total_co2e_kg: float
    transaction_count: int
    vendor_count: int
    latest_month: str | None
    latest_month_spend: float
    mom_change_pct: float | None
    carbon_intensity_per_1k: float
    cost_per_employee: float
    monthly_cost_per_employee: float
    employees: int
    open_anomalies: int
    high_risk_anomalies: int
    amount_at_stake: float
    savings_target: float
    savings_achieved: float
    by_month: list[MonthPoint]
    by_category: list[NamedAgg]
    by_department: list[NamedAgg]
    by_scope: list[NamedAgg]
    top_vendors: list[NamedAgg]


class FilterOptions(BaseModel):
    categories: list[str]
    departments: list[str]
    vendors: list[str]
    date_min: str | None
    date_max: str | None


class Transaction(BaseModel):
    txn_id: str
    date: str
    vendor: str
    category: str
    department: str
    amount: float
    description: str | None = None
    invoice_no: str | None = None
    co2e_kg: float
    scope: str | None = None
    travel_mode: str | None = None
    distance_km: float | None = None
    seats_purchased: float | None = None
    seats_used: float | None = None


class TransactionPage(BaseModel):
    items: list[Transaction]
    total: int
    page: int
    page_size: int
    pages: int


class Anomaly(BaseModel):
    id: str
    dataset_id: str
    type: str
    title: str
    vendor: str
    category: str
    severity: str
    amount_at_stake: float
    co2e_kg: float
    formula: str
    inputs: dict[str, str | int | float]
    evidence: list[str]
    status: str
    ai_explanation: str | None = None
    detected_at: str


class ScenarioParam(BaseModel):
    key: str
    label: str
    min: float
    max: float
    step: float
    default: float
    unit: str


class ScenarioOptionDef(BaseModel):
    key: str
    name: str
    description: str
    params: list[ScenarioParam]
    risks: list[str]
    formula: str


class ScenarioBaseline(BaseModel):
    label: str
    spend: float
    co2e_kg: float
    count: int
    extra: dict[str, float]


class ScenarioTemplate(BaseModel):
    id: str
    title: str
    issue: str
    baseline: ScenarioBaseline
    option_a: ScenarioOptionDef
    option_b: ScenarioOptionDef


class OptionResult(BaseModel):
    annual_savings: float
    carbon_reduction_kg: float
    implementation_cost: float
    payback_months: float | None
    net_3yr: float
    best: float
    expected: float
    worst: float
    score: float


class ScenarioComputeRequest(BaseModel):
    template_id: str
    params_a: dict[str, float] = {}
    params_b: dict[str, float] = {}


class ScenarioResult(BaseModel):
    template_id: str
    a: OptionResult
    b: OptionResult
    recommended: Literal["a", "b"]
    score_formula: str


class Roadmap(BaseModel):
    day_30: str
    day_60: str
    day_90: str


class Recommendation(BaseModel):
    id: str
    title: str
    source: str
    source_ref: str
    summary: str
    business_case: str
    roadmap: Roadmap
    target_savings: float
    carbon_reduction_kg: float
    status: Literal["pending", "approved", "rejected"]
    label: Literal["ai_drafted", "human_edited"]
    ai_generated: bool
    stage: Literal["planned", "in_progress", "done"]
    achieved_savings: float = 0
    reviewer: str | None = None
    review_note: str | None = None
    created_at: str
    updated_at: str


class DraftRequest(BaseModel):
    template_id: str | None = None
    option: Literal["a", "b"] | None = None
    params_a: dict[str, float] = {}
    params_b: dict[str, float] = {}
    anomaly_id: str | None = None


class RecommendationEdit(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    summary: str
    business_case: str
    roadmap: Roadmap
    target_savings: float = Field(ge=0)
    editor: str = Field(min_length=1, max_length=80)


class DecisionRequest(BaseModel):
    action: Literal["approve", "reject"]
    reviewer: str = Field(min_length=1, max_length=80)
    note: str = ""


class ProgressRequest(BaseModel):
    stage: Literal["planned", "in_progress", "done"]
    achieved_savings: float = Field(ge=0)
    actor: str = Field("Reviewer", min_length=1, max_length=80)


class AuditEntry(BaseModel):
    id: str
    action: str
    entity: str
    entity_id: str
    actor: str
    detail: str
    created_at: str


class ChatMessage(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    created_at: str


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class CapstoneSection(BaseModel):
    key: str
    title: str
    text: str
    words: int


class CapstonePack(BaseModel):
    sections: list[CapstoneSection]
    stats: dict[str, float]


class Member(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str
    created_at: str | None = None


class UserList(BaseModel):
    roles: list[str]
    users: list[Member]


class RoleIn(BaseModel):
    role: str


class Gateway(BaseModel):
    id: str  # razorpay | cashfree | stripe | paypal | square
    name: str
    currency: str
    price: float
    methods: str
    configured: bool
    test_mode: bool


class BillingStatus(BaseModel):
    plan: str
    is_pro: bool
    unlocked_at: str | None = None
    unlocked_by: str | None = None
    plan_name: str
    price: float
    currency: str
    features: list[str]
    payments_configured: bool
    test_mode: bool
    gateways: list[Gateway] = []


class BillingOrder(BaseModel):
    order_id: str
    amount: int  # paise, as Razorpay Checkout expects
    currency: str
    key_id: str
    name: str
    prefill_name: str = ""
    prefill_email: str = ""


class BillingVerifyIn(BaseModel):
    razorpay_order_id: str = Field(max_length=64)
    razorpay_payment_id: str = Field(max_length=64)
    razorpay_signature: str = Field(max_length=256)


class BillingCheckoutIn(BaseModel):
    provider: Literal["stripe", "paypal", "cashfree", "square", "razorpay"]
    origin_url: str = Field(max_length=300)


class BillingCheckout(BaseModel):
    provider: str
    ref: str
    redirect_url: str | None = None  # Stripe / PayPal / Square hosted page
    cashfree_session_id: str | None = None
    cashfree_mode: str | None = None  # sandbox | production


class BillingConfirmIn(BaseModel):
    provider: Literal["stripe", "paypal", "cashfree", "square", "razorpay"]
    ref: str = Field(max_length=120)


class PaymentRecord(BaseModel):
    order_id: str
    provider: str = "razorpay"
    amount: float
    currency: str
    status: str
    user_name: str = ""
    method: str | None = None
    created_at: str
    paid_at: str | None = None
