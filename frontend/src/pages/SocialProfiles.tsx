import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { ErrorState, PageHeader, Panel, Skeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { useMe } from "@/lib/hooks";

interface Profile {
  platform: string;
  label: string;
  url: string | null;
}

const queryKey = ["social-profiles"] as const;

function ProfileEditor({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState(profile.url ?? "");
  const cache = useQueryClient();
  const endpoint = "/social-profiles/" + encodeURIComponent(profile.platform);
  const save = useMutation({
    mutationFn: (value: string | null) => value === null
      ? apiDelete<Profile>(endpoint)
      : apiPut<Profile>(endpoint, { url: value }),
    retry: false,
    onSuccess: (updated) => {
      setUrl(updated.url ?? "");
      cache.setQueryData<Profile[]>(queryKey, (rows) =>
        rows?.map((row) => row.platform === updated.platform ? updated : row));
      toast.success(updated.url ? "Profile link saved." : "Profile link removed.");
    },
  });

  return (
    <form className="mt-4 space-y-3" onSubmit={(event) => {
      event.preventDefault();
      if (url.trim() && !save.isPending) save.mutate(url.trim());
    }}>
      <label className="grid gap-1 text-sm" htmlFor="social-profile-url">{profile.label} URL
        <input id="social-profile-url" type="url" required maxLength={2048} inputMode="url"
          autoCapitalize="none" spellCheck={false} autoComplete="url" value={url}
          placeholder="https://" disabled={save.isPending}
          onChange={(event) => { setUrl(event.target.value); save.reset(); }}
          className="w-full rounded-md border border-line bg-panel px-3 py-2" />
      </label>
      {save.isError && <p role="alert" className="text-sm text-red-300">{errorMessage(save.error)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending || !url.trim() || url.trim() === profile.url}>Save link</Button>
        {profile.url && <Button type="button" variant="outline" disabled={save.isPending}
          onClick={() => save.mutate(null)}>Remove link</Button>}
      </div>
    </form>
  );
}

export default function SocialProfiles() {
  const { data: me } = useMe();
  const profiles = useQuery({ queryKey, queryFn: () => apiGet<Profile[]>("/social-profiles") });
  const [editing, setEditing] = useState(false);
  const [platform, setPlatform] = useState("github");
  const items = profiles.data ?? [];
  const linked = items.filter((item) => item.url);
  const selected = items.find((item) => item.platform === platform);
  const admin = me?.role === "admin";

  return <div className="max-w-3xl space-y-5">
    <PageHeader eyebrow="Workspace" title="Social profiles" description="Accounts and communities linked to this SpendLens project."
      actions={admin && <Button variant="outline" aria-expanded={editing}
        onClick={() => setEditing(!editing)}>{editing ? "Close editor" : "Manage links"}</Button>} />
    {profiles.isError ? <ErrorState message={errorMessage(profiles.error)}
      onRetry={() => profiles.refetch()} testId="social-profiles-error" />
      : profiles.isLoading ? <Skeleton className="h-28" /> : <>
        <Panel title="Project accounts" testId="social-profiles">
          {linked.length === 0 && <p className="text-sm text-muted-foreground">No social profiles have been added yet.</p>}
          <ul className="divide-y divide-line">
            {linked.map((profile) => <li key={profile.platform}>
              <a href={profile.url!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                aria-label={profile.label + " profile (opens in a new tab)"}
                className="flex items-center justify-between gap-3 rounded py-3 hover:text-emerald-glow focus-visible:outline">
                <span className="min-w-0">
                  <span className="block font-medium">{profile.label}</span>
                  <span className="block break-all text-xs text-muted-foreground">{profile.url}</span>
                </span>
                <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
              </a>
            </li>)}
          </ul>
        </Panel>
        {admin && editing && selected && <Panel title="Manage links" testId="manage-social-profiles">
          <label htmlFor="social-platform" className="grid gap-1 text-sm">Platform
            <select id="social-platform" value={platform} onChange={(event) => setPlatform(event.target.value)}
              className="rounded-md border border-line bg-panel px-3 py-2">
              {items.map((item) => <option key={item.platform} value={item.platform}>{item.label}</option>)}
            </select>
          </label>
          <ProfileEditor key={selected.platform} profile={selected} />
        </Panel>}
      </>}
  </div>;
}
