import { ApiError } from "@/lib/api";

export const money = (x: number | null | undefined, compact = false): string => {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  if (compact) {
    const a = Math.abs(x);
    if (a >= 1e9) return `${x < 0 ? "-" : ""}$${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `${x < 0 ? "-" : ""}$${(a / 1e6).toFixed(2)}M`;
    if (a >= 1e4) return `${x < 0 ? "-" : ""}$${(a / 1e3).toFixed(1)}k`;
  }
  return x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
};

export const num = (x: number | null | undefined, digits = 0): string =>
  x === null || x === undefined ? "—" : x.toLocaleString("en-US", { maximumFractionDigits: digits });

export const carbon = (kg: number | null | undefined): string => {
  if (kg === null || kg === undefined) return "—";
  const a = Math.abs(kg);
  if (a >= 100_000) return `${num(kg / 1000)} t`;
  return a >= 1000 ? `${num(kg / 1000, 1)} t` : `${num(kg)} kg`;
};

export const pct = (x: number | null | undefined, signed = true): string =>
  x === null || x === undefined ? "—" : `${signed && x > 0 ? "+" : ""}${x.toFixed(1)}%`;

export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Human-readable message from any thrown error (FastAPI `detail` string or validation list). */
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    if (body && typeof body.detail === "string") return body.detail;
    if (body && Array.isArray(body.detail)) return "Some fields are invalid — please check your input.";
    if (err.status >= 500) return "The server had a problem. Please retry in a moment.";
  }
  if (err instanceof TypeError) return "Can't reach the server — you may be offline.";
  return fallback;
}

export const SEVERITY_STYLES: Record<string, string> = {
  critical: "bg-[#2D1214] text-[#FECACA] border-[#7F1D1D]",
  high: "bg-[#2A1A0B] text-[#FED7AA] border-[#9A3412]",
  medium: "bg-[#2A2408] text-[#FDE68A] border-[#854D0E]",
  low: "bg-[#0F1D2B] text-[#BFDBFE] border-[#1E3A5F]",
};

export const CHART = {
  spend: "#38BDF8",
  spend2: "#818CF8",
  carbon: "#34D399",
  moss: "#A3E635",
  amber: "#FBBF24",
  coral: "#F87171",
  grid: "#1E293B",
  palette: ["#38BDF8", "#34D399", "#818CF8", "#FBBF24", "#F87171", "#A3E635", "#22D3EE", "#F472B6", "#94A3B8", "#FB923C"],
};
