import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader, Panel, ErrorState, Skeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/hooks";
import { dateTime, errorMessage } from "@/lib/format";
import type { Member, UserList } from "@/lib/types";

const LABEL: Record<string, string> = { admin: "Admin", member: "Member" };

export default function Users() {
  const qc = useQueryClient();
  const { data: me, error: meError, refetch: retryMe } = useMe();
  const [email, setEmail] = useState("");
  const invite = useMutation({
    mutationFn: (address: string) => apiPost("/users/invitations", { email: address }),
    retry: false,
    onSuccess: () => { setEmail(""); toast.success("Member invitation sent."); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["users"],
    queryFn: () => apiGet<UserList>("/users"),
    enabled: me?.role === "admin",
  });
  const setRole = useMutation({
    mutationFn: (v: { id: string; role: string }) => apiPatch<Member>(`/users/${v.id}/role`, { role: v.role }),
    onSuccess: (m) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(`${m.name || m.email} is now ${LABEL[m.role] ?? m.role}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (meError) return <ErrorState message={errorMessage(meError)} onRetry={() => retryMe()} testId="me-error" />;
  if (!me) return <Skeleton className="h-40" />;
  if (me.role !== "admin") return <Navigate to="/" replace />;

  return (
    <div>
      <PageHeader eyebrow="Workspace access" title="People & roles"
        description="Invite colleagues as members and review the roles of people who have signed in." />
      <Panel title="Invite a member" subtitle="The recipient gets a personal sign-up link and appears below after their first sign-in." testId="invite-panel">
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          if (!invite.isPending && email.trim()) invite.mutate(email.trim());
        }}>
          <label className="grid gap-1 text-sm">Email address
            <input type="email" required maxLength={254} value={email} disabled={invite.isPending}
              onChange={(event) => setEmail(event.target.value)} autoComplete="off"
              className="rounded-md border border-line bg-panel px-3 py-2" />
          </label>
          <Button type="submit" disabled={invite.isPending}>{invite.isPending ? "Sending…" : "Invite as member"}</Button>
        </form>
      </Panel>
      <Panel title="Signed-in people" subtitle={data ? `${data.users.length} people` : undefined} testId="users-panel">
        {isError ? <ErrorState message={errorMessage(error)} onRetry={() => refetch()} testId="users-error" />
          : isLoading || !data ? <Skeleton className="h-40" />
          : (
            <Table data-testid="users-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="w-[180px]">Role</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((u) => (
                  <TableRow key={u.user_id} data-testid={`user-row-${u.user_id}`}>
                    <TableCell className="text-sm">
                      {u.name || "—"}
                      {u.user_id === me?.user_id && <Badge variant="outline" className="ml-2 text-[10px]">You</Badge>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground" data-testid={`user-email-${u.user_id}`}>{u.email}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{u.created_at ? dateTime(u.created_at) : "—"}</TableCell>
                    <TableCell>
                      <Select value={u.role} onValueChange={(v: string | null) => v && v !== u.role && setRole.mutate({ id: u.user_id, role: v })}>
                        <SelectTrigger className="h-8 w-[150px] border-line bg-panel text-xs" data-testid={`user-role-select-${u.user_id}`} aria-label="Role">
                          <SelectValue>{(v) => LABEL[v as string] ?? (v as string)}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {data.roles.map((r) => (
                            <SelectItem key={r} value={r} data-testid={`user-role-option-${r}`}>{LABEL[r] ?? r}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
      </Panel>
    </div>
  );
}
