import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { BillingStatus, DatasetList, Job, Member } from "@/lib/types";

export function useDatasets() {
  return useQuery({
    queryKey: ["datasets"],
    queryFn: () => apiGet<DatasetList>("/datasets"),
    // keep polling while the sample is being prepared or an upload is processing
    refetchInterval: (q) => {
      const d = q.state.data;
      if (!d) return 3000;
      return d.items.some((i) => i.status === "processing") || !d.active_id ? 2500 : false;
    },
  });
}

/** Active dataset id, or null while nothing is ready. Used in every data query key. */
export function useActiveId(): string | null {
  return useDatasets().data?.active_id ?? null;
}

export function useJob(jobId: string | null) {
  return useQuery({
    queryKey: ["job", jobId],
    queryFn: () => apiGet<Job>(`/jobs/${jobId}`),
    enabled: !!jobId,
    refetchInterval: (q) => (q.state.data && ["done", "failed"].includes(q.state.data.status) ? false : 800),
  });
}

/** The signed-in person and their workspace role (the server enforces it on every call). */
export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => apiGet<Member>("/me"), staleTime: 60_000 });
}

export function useIsAdmin(): boolean {
  return useMe().data?.role === "admin";
}

/** Workspace plan (free / pro); Pro-only routes answer 402 when this is free. */
export function useBilling() {
  return useQuery({ queryKey: ["billing"], queryFn: () => apiGet<BillingStatus>("/billing"), staleTime: 30_000 });
}
