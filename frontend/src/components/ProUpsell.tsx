import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useBilling } from "@/lib/hooks";
import { cn } from "@/lib/utils";

/** Shown on Pro-only pages while the workspace is on the free plan. */
export default function ProUpsell({ feature }: { feature: string }) {
  const { data } = useBilling();
  if (!data || data.is_pro || !data.payments_configured) return null;
  return (
    <div className="panel mb-5 flex flex-col gap-3 border-emerald-500/30 bg-emerald-500/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between animate-rise" data-testid="pro-upsell">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-glow"><Sparkles className="size-4" /></span>
        <div>
          <p className="text-sm font-semibold">{feature} is part of {data.plan_name}</p>
          <p className="text-xs text-muted-foreground">One payment of ₹{data.price.toLocaleString("en-IN")} unlocks it for everyone in this workspace.</p>
        </div>
      </div>
      <Link to="/billing" className={cn(buttonVariants({ size: "sm" }), "shrink-0")} data-testid="pro-upsell-upgrade-link">See Pro plan</Link>
    </div>
  );
}
