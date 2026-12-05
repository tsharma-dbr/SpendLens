import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, Award, Bell, Bot, CheckSquare, Database, Download, FileDown, LayoutDashboard, Menu,
  CreditCard, Link2, SlidersHorizontal, Table2, UploadCloud, Users as UsersIcon, WifiOff,
} from "lucide-react";
import { UserButton } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Toaster } from "@/components/ui/sonner";
import { apiGet, apiPost } from "@/lib/api";
import { useDatasets, useMe } from "@/lib/hooks";
import { FiltersProvider } from "@/lib/filters";
import { errorMessage, money, num } from "@/lib/format";
import type { Anomaly, DatasetList } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
  { label: "Electricity emissions", icon: Database, path: "/", testId: "nav-egrid" },
  { label: "Spend dashboard", icon: LayoutDashboard, path: "/spend", testId: "nav-dashboard" },
  { label: "Transactions", icon: Table2, path: "/transactions", testId: "nav-transactions" },
  { label: "Mobile spend analysis", icon: SlidersHorizontal, path: "/mobile/spend", testId: "nav-mobile" },
  { label: "Anomaly Radar", icon: AlertTriangle, path: "/anomalies", testId: "nav-anomalies" },
  { label: "Scenario Simulator", icon: SlidersHorizontal, path: "/scenarios", testId: "nav-scenarios" },
  { label: "Advisor Chat", icon: Bot, path: "/advisor", testId: "nav-advisor" },
  { label: "Decisions & Actions", icon: CheckSquare, path: "/decisions", testId: "nav-decisions" },
  { label: "Data Upload", icon: UploadCloud, path: "/upload", testId: "nav-upload" },
  { label: "Executive Exports", icon: FileDown, path: "/exports", testId: "nav-exports" },
  { label: "Capstone Pack", icon: Award, path: "/capstone", testId: "nav-capstone" },
  { label: "Social profiles", icon: Link2, path: "/social-profiles", testId: "nav-social-profiles" },
  { label: "Plan & Billing", icon: CreditCard, path: "/billing", testId: "nav-billing" },
];
const ADMIN_NAV = [{ label: "People & Roles", icon: UsersIcon, path: "/users", testId: "nav-users" }];

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-5 py-5">
      <img src="/icon-192.png" alt="" className="size-8 rounded-md" />
      <div>
        <p className="font-heading text-[17px] font-extrabold tracking-tight" data-testid="brand-name">SpendLens</p>
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Cost · Carbon · Advisor</p>
      </div>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { data: me } = useMe();
  const items = me?.role === "admin" ? [...NAV, ...ADMIN_NAV] : NAV;
  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
      {items.map((n) => (
        <NavLink
          key={n.path}
          to={n.path}
          end={n.path === "/"}
          onClick={onNavigate}
          data-testid={n.testId}
          className={({ isActive }) => cn(
            "group flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] transition-[background-color,color] duration-150",
            isActive ? "bg-sidebar-accent text-emerald-glow" : "text-sidebar-foreground/75 hover:bg-white/[0.03] hover:text-sidebar-foreground",
          )}
        >
          {({ isActive }) => (
            <>
              <n.icon className={cn("size-4 shrink-0", isActive ? "text-emerald-glow" : "text-muted-foreground group-hover:text-foreground")} />
              {n.label}
              {isActive && <span className="ml-auto size-1.5 rounded-full bg-emerald-glow" />}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function DatasetSwitcher({ onGrid }: { onGrid: boolean }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useDatasets();
  const ready = data?.items.filter((d) => d.status === "ready") ?? [];
  const names = Object.fromEntries(ready.map((d) => [d.id, d.name]));
  const switcher = useMutation({
    mutationFn: (id: string) => apiPost<DatasetList>("/datasets/active", { dataset_id: id }),
    onSuccess: (res) => {
      qc.setQueryData(["datasets"], res);
      if (onGrid) navigate("/spend");
      qc.invalidateQueries();
      toast.success(`Switched to ${names[res.active_id ?? ""] ?? "dataset"}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  function chooseDataset(id: string) {
    if (id === "epa-egrid-2023") navigate("/");
    else if (id === data?.active_id && onGrid) navigate("/spend");
    else if (id) switcher.mutate(id);
  }
  return (
    <Select value={onGrid ? "epa-egrid-2023" : data?.active_id ?? ""} onValueChange={chooseDataset}>
      <SelectTrigger className="h-8 max-w-[260px] gap-2 border-line bg-panel text-xs" data-testid="dataset-version-selector" aria-label="Dataset version">
        <Database className="size-3.5 text-emerald-glow" />
        <SelectValue>{(v) => v === "epa-egrid-2023" ? "EPA eGRID2023" : names[v as string] ?? "Select dataset"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="epa-egrid-2023">EPA eGRID2023 · Electricity emissions</SelectItem>
        {ready.map((d) => (
          <SelectItem key={d.id} value={d.id} data-testid={`dataset-option-${d.id}`}>
            <span className="flex flex-col">
              <span>{d.name}</span>
              <span className="text-[11px] text-muted-foreground">{num(d.row_count)} rows · {money(d.total_spend, true)}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AlertsBell() {
  const navigate = useNavigate();
  const { data: ds } = useDatasets();
  const { data } = useQuery({
    queryKey: ["anomalies", ds?.active_id],
    queryFn: () => apiGet<Anomaly[]>("/anomalies"),
    enabled: !!ds?.active_id,
  });
  const urgent = (data ?? []).filter((a) => a.severity === "critical" || a.severity === "high");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label="Alerts" data-testid="alerts-bell-button" className="relative" />}
      >
        <Bell className="size-4" />
        {urgent.length > 0 && (
          <span className="num absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white" data-testid="alerts-count">
            {urgent.length > 9 ? "9+" : urgent.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Unusual-spend alerts</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {urgent.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">No high-severity alerts.</p>}
        {urgent.slice(0, 6).map((a) => (
          <DropdownMenuItem key={a.id} onClick={() => navigate(`/anomalies#${a.id}`)} data-testid={`alert-item-${a.id}`}>
            <span className="flex flex-col gap-0.5">
              <span className="text-xs leading-snug">{a.title}</span>
              <span className="num text-[11px] text-red-300">{money(a.amount_at_stake)} at stake · {a.severity}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {urgent.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/anomalies")} data-testid="alerts-view-all">View all anomalies →</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function useInstall() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  const standalone = typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches;
  const install = async () => {
    if (evt) {
      await evt.prompt();
      setEvt(null);
    } else {
      toast.info("To install: open the browser menu and choose “Install SpendLens” / “Add to Home Screen”.");
    }
  };
  return { canPrompt: !!evt, standalone, install };
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

function UserMenu() {
  const { data: me } = useMe();
  return (
    <div className="flex items-center gap-2 border-l border-line pl-3" data-testid="user-menu">
      {me && (
        <span className="hidden flex-col items-end leading-tight sm:flex">
          <span className="max-w-[140px] truncate text-xs font-medium" data-testid="user-menu-name">{me.name || me.email}</span>
          <span className={cn("text-[10px] uppercase tracking-[0.14em]", me.role === "admin" ? "text-emerald-glow" : "text-muted-foreground")} data-testid="user-menu-role">
            {me.role}
          </span>
        </span>
      )}
      <UserButton />
    </div>
  );
}

function SeedBanner(): ReactNode {
  const { data, isError } = useDatasets();
  if (isError || !data || data.active_id) return null;
  return (
    <div className="mb-5 flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm" data-testid="seed-banner">
      <span className="size-2 rounded-full bg-amber-400 animate-pulse-dot" />
      Preparing the Northwind Group sample (50,000 transactions). This takes a few seconds — views will fill in automatically.
    </div>
  );
}

export default function AppShell() {
  const [open, setOpen] = useState(false);
  const { standalone, install } = useInstall();
  const online = useOnline();
  const location = useLocation();
  const onGrid = ["/", "/mobile"].includes(location.pathname.replace(/\/+$/, "") || "/");
  const current = [...NAV, ...ADMIN_NAV].find((n) => (n.path === "/" ? location.pathname === "/" : location.pathname.startsWith(n.path)));

  return (
    <FiltersProvider>
      <div className="min-h-screen bg-background">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar lg:flex">
          <Brand />
          <NavList />
          <div className="mt-auto space-y-2 p-4">
            {!standalone && (
              <Button variant="outline" size="sm" className="w-full justify-start border-line" onClick={install} data-testid="install-app-button">
                <Download className="size-3.5" /> Install desktop app
              </Button>
            )}
            <p className="px-1 text-[10px] leading-relaxed text-muted-foreground">
              AI explains, people decide. Every figure is computed from your data.
            </p>
          </div>
        </aside>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="left" className="w-[260px] overflow-y-auto border-sidebar-border bg-sidebar p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <Brand />
            <NavList onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>

        <div className="lg:pl-[248px]">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-background/80 px-4 backdrop-blur-xl md:px-6">
            <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu" data-testid="mobile-menu-button">
              <Menu className="size-4" />
            </Button>
            <p className="hidden text-sm font-medium text-muted-foreground md:block" data-testid="topbar-section">{onGrid ? "Electricity emissions" : current?.label}</p>
            <div className="ml-auto flex items-center gap-2">
              {!online && (
                <span className="flex items-center gap-1.5 rounded-md border border-amber-500/30 px-2 py-1 text-[11px] text-amber-300" data-testid="offline-badge">
                  <WifiOff className="size-3" /> Offline
                </span>
              )}
              <DatasetSwitcher onGrid={onGrid} />
              {!onGrid && <AlertsBell />}
              <UserMenu />
            </div>
          </header>
          <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-8 md:py-8">
            {!onGrid && <SeedBanner />}
            <Outlet />
          </main>
        </div>
        <Toaster richColors />
      </div>
    </FiltersProvider>
  );
}
