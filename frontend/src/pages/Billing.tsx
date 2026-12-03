import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, CreditCard, ExternalLink, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, ErrorState, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { useBilling, useIsAdmin } from "@/lib/hooks";
import { dateTime, errorMessage } from "@/lib/format";
import { openCheckout } from "@/lib/razorpay";
import { redirectToCashfree } from "@/lib/cashfree";
import type { BillingCheckout, BillingOrder, BillingStatus, Gateway, GatewayId, PaymentRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmt = (x: number, cur: string) =>
  cur === "INR" ? `₹${x.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : `$${x.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const PENDING_KEY = "spendlens-pending-payment";
const NAMES: Record<string, string> = { razorpay: "Razorpay", cashfree: "Cashfree", stripe: "Stripe", paypal: "PayPal", square: "Square" };

export default function Billing() {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const { data: b, isLoading, isError, error, refetch } = useBilling();
  const payments = useQuery({
    queryKey: ["billing-payments"],
    queryFn: () => apiGet<PaymentRecord[]>("/billing/payments"),
    enabled: isAdmin,
  });
  const [busy, setBusy] = useState<GatewayId | null>(null);
  const [pending, setPending] = useState<{ provider: GatewayId; ref: string } | null>(() => {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null"); } catch { return null; }
  });

  const unlocked = (res: BillingStatus | null) => {
    if (res?.is_pro) {
      qc.setQueryData(["billing"], res);
      toast.success("Payment received — SpendLens Pro is unlocked for the whole workspace");
      localStorage.removeItem(PENDING_KEY);
      setPending(null);
    }
    qc.invalidateQueries({ queryKey: ["billing-payments"] });
  };

  const confirm = useMutation({
    mutationFn: (v: { provider: GatewayId; ref: string }) => apiPost<BillingStatus>("/billing/confirm", v),
    onSuccess: unlocked,
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Back from a hosted checkout page (Stripe / PayPal / Cashfree): confirm with the provider, once.
  const handled = useRef(false);
  useEffect(() => {
    const provider = params.get("provider") as GatewayId | null;
    if (!provider || handled.current) return;
    handled.current = true;
    const ref = params.get("ref") ?? params.get("token"); // PayPal returns ?token=<order id>
    if (params.get("cancelled")) toast("Checkout cancelled — you have not been charged");
    else if (ref) confirm.mutate({ provider, ref });
    setParams({}, { replace: true });
  }, [params, setParams, confirm]);

  const upgrade = useMutation({
    mutationFn: async (g: Gateway): Promise<BillingStatus | null> => {
      setBusy(g.id);
      if (g.id === "razorpay") {
        const order = await apiPost<BillingOrder>("/billing/order");
        const signed = await openCheckout(order);
        if (!signed) { toast("Checkout closed — you have not been charged"); return null; }
        return apiPost<BillingStatus>("/billing/verify", signed);
      }
      const c = await apiPost<BillingCheckout>("/billing/checkout", { provider: g.id, origin_url: window.location.origin });
      if (c.provider === "cashfree" && c.cashfree_session_id) {
        await redirectToCashfree(c.cashfree_session_id, c.cashfree_mode ?? "sandbox");
      } else if (c.provider === "square" && c.redirect_url) {
        // Square invoices have no return link: pay in a new tab, then check here.
        const p = { provider: c.provider, ref: c.ref };
        localStorage.setItem(PENDING_KEY, JSON.stringify(p));
        setPending(p);
        window.open(c.redirect_url, "_blank", "noopener");
      } else if (c.redirect_url) {
        window.location.assign(c.redirect_url);
      }
      return null;
    },
    onSuccess: unlocked,
    onError: (e) => toast.error(errorMessage(e, e instanceof Error ? e.message : undefined)),
    onSettled: () => setBusy(null),
  });

  if (isError) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} testId="billing-error" />;
  if (isLoading || !b) return <Skeleton className="h-72" />;
  const usd = b.gateways.find((g) => g.currency === "USD");

  return (
    <div>
      <PageHeader eyebrow="Plan & billing" title={b.is_pro ? "You're on SpendLens Pro" : "Upgrade the workspace to Pro"}
        description="One payment covers everyone who signs in to this workspace. Calculations, dashboards, anomaly formulas and scenarios stay free." />

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <section className={cn("panel relative overflow-hidden p-6 md:p-8", b.is_pro && "border-emerald-500/40")} data-testid="billing-plan-card">
          <div className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-emerald-500/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center gap-2">
            <Sparkles className="size-4 text-emerald-glow" />
            <h2 className="font-heading text-xl font-extrabold tracking-tight">{b.plan_name}</h2>
            {b.is_pro
              ? <Badge className="bg-emerald-500/15 text-emerald-glow" data-testid="billing-plan-status">Active</Badge>
              : <Badge variant="outline" data-testid="billing-plan-status">Free plan</Badge>}
            {b.test_mode && <Badge variant="outline" className="border-amber-500/40 text-amber-300" data-testid="billing-test-mode">Test mode</Badge>}
          </div>
          <p className="relative mt-4 flex flex-wrap items-baseline gap-2">
            <span className="font-heading text-4xl font-extrabold tracking-tight" data-testid="billing-price">{fmt(b.price, "INR")}</span>
            {usd && <span className="text-lg font-semibold text-muted-foreground" data-testid="billing-price-usd">or {fmt(usd.price, "USD")}</span>}
            <span className="text-sm text-muted-foreground">one-time</span>
          </p>
          <ul className="relative mt-6 space-y-3">
            {b.features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-glow" /> {f}
              </li>
            ))}
          </ul>

          <div className="relative mt-8">
            {b.is_pro ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="billing-unlocked-info">
                <BadgeCheck className="size-4 text-emerald-glow" />
                Unlocked{b.unlocked_by ? ` by ${b.unlocked_by}` : ""}{b.unlocked_at ? ` on ${dateTime(b.unlocked_at)}` : ""}.
              </p>
            ) : !b.payments_configured ? (
              <p className="text-sm text-muted-foreground" data-testid="billing-not-configured">Payments are not set up yet, so every Pro feature is open to everyone for now.</p>
            ) : !isAdmin ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="billing-admin-only">
                <Lock className="size-4" /> Ask a workspace admin to upgrade.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Choose a payment option below. Pro is applied only after the payment provider itself confirms the payment.</p>
            )}
            {(confirm.isPending || pending) && !b.is_pro && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-line bg-panel p-3 text-sm" data-testid="billing-pending">
                {confirm.isPending ? <Loader2 className="size-4 animate-spin text-emerald-glow" /> : <ExternalLink className="size-4" />}
                <span>{confirm.isPending ? "Confirming your payment with the provider…" : `Finish paying in the ${NAMES[pending!.provider]} tab, then check here.`}</span>
                {pending && !confirm.isPending && (
                  <Button size="sm" variant="outline" onClick={() => confirm.mutate(pending)} data-testid="billing-check-payment-btn">I've paid — check now</Button>
                )}
              </div>
            )}
          </div>
        </section>

        <Panel title="What stays free" testId="billing-free-panel">
          <ul className="space-y-2.5 text-sm text-muted-foreground">
            {["Uploading and cleaning datasets of any size", "Executive dashboard, transactions explorer and filters",
              "Anomaly radar with formulas and money at stake", "Scenario comparisons and the decision tracker",
              "CSV export and the capstone overview PDF"].map((t) => (
              <li key={t} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0" /> {t}</li>
            ))}
          </ul>
        </Panel>
      </div>

      {!b.is_pro && (
        <Panel title="Payment options" subtitle="India: rupee gateways · International: US dollar gateways" className="mt-5" testId="billing-gateways-panel">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {b.gateways.map((g) => (
              <div key={g.id} className={cn("flex flex-col justify-between gap-3 rounded-lg border p-4 transition-colors duration-150",
                g.configured ? "border-line bg-panel hover:border-emerald-500/40" : "border-dashed border-line/70 opacity-70")}
                data-testid={`gateway-card-${g.id}`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-heading text-base font-bold">{g.name}</p>
                    {g.configured
                      ? <Badge variant="outline" className={g.test_mode ? "border-amber-500/40 text-amber-300" : "border-emerald-500/40 text-emerald-glow"} data-testid={`gateway-status-${g.id}`}>{g.test_mode ? "Test" : "Live"}</Badge>
                      : <Badge variant="outline" className="text-muted-foreground" data-testid={`gateway-status-${g.id}`}>Not set up</Badge>}
                  </div>
                  <p className="mt-1 font-heading text-xl font-extrabold" data-testid={`gateway-price-${g.id}`}>{fmt(g.price, g.currency)}</p>
                  <p className="text-xs text-muted-foreground">{g.methods}</p>
                </div>
                <Button size="sm" disabled={!isAdmin || !g.configured || upgrade.isPending} onClick={() => upgrade.mutate(g)}
                  data-testid={`gateway-pay-btn-${g.id}`} className="transition-transform duration-150 active:scale-[0.98]">
                  {busy === g.id ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                  {g.configured ? `Pay with ${g.name}` : "Not available yet"}
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {isAdmin && (
        <Panel title="Payment history" subtitle="Visible to admins only" className="mt-5" testId="billing-history-panel">
          {payments.isError ? <ErrorState message={errorMessage(payments.error)} onRetry={() => payments.refetch()} testId="billing-history-error" />
            : payments.isLoading ? <Skeleton className="h-24" />
            : !payments.data?.length ? <p className="py-6 text-center text-sm text-muted-foreground" data-testid="billing-history-empty">No payments yet.</p>
            : (
              <Table data-testid="billing-history-table">
                <TableHeader>
                  <TableRow><TableHead>Date</TableHead><TableHead>Paid by</TableHead><TableHead>Gateway</TableHead><TableHead>Method</TableHead><TableHead>Amount</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {payments.data.map((p) => (
                    <TableRow key={p.order_id} data-testid={`billing-payment-${p.order_id}`}>
                      <TableCell className="text-xs">{dateTime(p.paid_at ?? p.created_at)}</TableCell>
                      <TableCell className="text-sm">{p.user_name || "—"}</TableCell>
                      <TableCell className="text-sm" data-testid={`billing-payment-gateway-${p.order_id}`}>{NAMES[p.provider] ?? p.provider}</TableCell>
                      <TableCell className="text-xs uppercase text-muted-foreground">{p.method ?? "—"}</TableCell>
                      <TableCell className="num text-sm">{fmt(p.amount, p.currency)}</TableCell>
                      <TableCell><Badge variant="outline" className={p.status === "paid" ? "border-emerald-500/40 text-emerald-glow" : "text-muted-foreground"}>{p.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </Panel>
      )}
    </div>
  );
}
