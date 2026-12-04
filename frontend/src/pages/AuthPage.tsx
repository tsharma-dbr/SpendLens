import { Navigate, useSearchParams } from "react-router-dom";
import { SignIn, SignUp, useAuth } from "@clerk/react";
import { BarChart3, Leaf, ShieldCheck } from "lucide-react";

const POINTS = [
  { icon: BarChart3, text: "Every figure is computed from your own spend data" },
  { icon: Leaf, text: "Cost and carbon side by side, per vendor and department" },
  { icon: ShieldCheck, text: "AI explains and drafts — people review and decide" },
];

export default function AuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
  const { isLoaded, isSignedIn } = useAuth();
  const [params] = useSearchParams();
  const mobile = params.get("next") === "mobile";
  const destination = mobile ? "/mobile" : undefined;
  if (isLoaded && isSignedIn) return <Navigate to={destination ?? "/"} replace />;

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-line bg-sidebar p-12 lg:flex" data-testid="auth-brand-panel">
        <div className="pointer-events-none absolute -left-24 top-1/3 size-[420px] rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <img src="/icon-192.png" alt="" className="size-9 rounded-md" />
          <div>
            <p className="font-heading text-lg font-extrabold tracking-tight">SpendLens</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Cost · Carbon · Advisor</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight">
            See where the money and the carbon go.
          </h1>
          <ul className="mt-8 space-y-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-sm text-muted-foreground">
                <p.icon className="mt-0.5 size-4 shrink-0 text-emerald-glow" />
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-muted-foreground">Shared workspace for finance, operations and sustainability teams.</p>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10" data-testid={`${mode}-page`}>
        <div className="mb-6 flex items-center gap-2 lg:hidden">
          <img src="/icon-192.png" alt="" className="size-8 rounded-md" />
          <p className="font-heading text-lg font-extrabold tracking-tight">SpendLens</p>
        </div>
        {mode === "sign-in"
          ? <SignIn routing="path" path="/sign-in" signUpUrl={mobile ? "/sign-up?next=mobile" : "/sign-up"} forceRedirectUrl={destination} withSignUp />
          : <SignUp routing="path" path="/sign-up" signInUrl={mobile ? "/sign-in?next=mobile" : "/sign-in"} forceRedirectUrl={destination} />}
      </main>
    </div>
  );
}
