import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, CreditCard, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, ErrorState, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPost } from "@/lib/api";
import { useBilling, useIsAdmin } from "@/lib/hooks";
import { dateTime, errorMessage } from "@/lib/format";
import { openCheckout } from "@/lib/razorpay";
import type { BillingOrder, BillingStatus, PaymentRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const inr = (x: number) => `₹${x.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default function Billing() {
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const { data: b, isLoading, isError, error, refetch } = useBilling();
  const payments = useQuery({
    queryKey: ["billing-payments"],
    queryFn: () => apiGet<PaymentRecord[]>("/billing/payments"),
    enabled: isAdmin,
  });
  const [stage, setStage] = useState<"idle" | "checkout" | "verifying">("idle");

  const upgrade = useMutation({
    mutationFn: async (): Promise<BillingStatus | null> => {
      setStage("checkout");
      const order = await apiPost<BillingOrder>("/billing/order");
      const signed = await openCheckout(order);
      if (!signed) return null; // closed the checkout window
      setStage("verifying");
      return apiPost<BillingStatus>("/billing/verify", signed);
    },
    onSuccess: (res) => {
      if (res?.is_pro) {
        qc.setQueryData(["billing"], res);
        toast.success("Payment received — SpendLens Pro is unlocked for the whole workspace");
      } else if (res === null) {
        toast("Checkout closed — you have not been charged");
      }
    },
    onError: (e) => toast.error(errorMessage(e, e instanceof Error ? e.message : undefined)),
    onSettled: () => {
      setStage("idle");
      qc.invalidateQueries({ queryKey: ["billing-payments"] });
    },
  });

  if (isError) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} testId="billing-error" />;
  if (isLoading || !b) return <Skeleton className="h-72" />;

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
          <p className="relative mt-4 flex items-baseline gap-2">
            <span className="font-heading text-4xl font-extrabold tracking-tight" data-testid="billing-price">{inr(b.price)}</span>
            <span className="text-sm text-muted-foreground">one-time · {b.currency}</span>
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
            ) : isAdmin ? (
              <Button size="lg" onClick={() => upgrade.mutate()} disabled={upgrade.isPending} data-testid="billing-upgrade-btn"
                className="transition-transform duration-150 active:scale-[0.98]">
                {upgrade.isPending ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                {stage === "verifying" ? "Confirming payment…" : stage === "checkout" ? "Opening Razorpay…" : `Pay ${inr(b.price)} with Razorpay`}
              </Button>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="billing-admin-only">
                <Lock className="size-4" /> Ask a workspace admin to upgrade.
              </p>
            )}
            {!b.is_pro && b.payments_configured && isAdmin && (
              <p className="mt-3 text-xs text-muted-foreground">Card, UPI, netbanking and wallets via Razorpay. The upgrade is applied only after Razorpay confirms the payment.</p>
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

      {isAdmin && (
        <Panel title="Payment history" subtitle="Visible to admins only" className="mt-5" testId="billing-history-panel">
          {payments.isError ? <ErrorState message={errorMessage(payments.error)} onRetry={() => payments.refetch()} testId="billing-history-error" />
            : payments.isLoading ? <Skeleton className="h-24" />
            : !payments.data?.length ? <p className="py-6 text-center text-sm text-muted-foreground" data-testid="billing-history-empty">No payments yet.</p>
            : (
              <Table data-testid="billing-history-table">
                <TableHeader>
                  <TableRow><TableHead>Date</TableHead><TableHead>Paid by</TableHead><TableHead>Method</TableHead><TableHead>Amount</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {payments.data.map((p) => (
                    <TableRow key={p.order_id} data-testid={`billing-payment-${p.order_id}`}>
                      <TableCell className="text-xs">{dateTime(p.paid_at ?? p.created_at)}</TableCell>
                      <TableCell className="text-sm">{p.user_name || "—"}</TableCell>
                      <TableCell className="text-xs uppercase text-muted-foreground">{p.method ?? "—"}</TableCell>
                      <TableCell className="num text-sm">{inr(p.amount)}</TableCell>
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
