import { useEffect, useRef } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@clerk/react";
import { setTokenGetter } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

/** Signed-in gate for the workspace: wires Clerk's token into every API call and wipes
 *  cached data whenever the signed-in person changes. Signed-out visitors go to /sign-in. */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const lastUser = useRef<string | null | undefined>(undefined);

  // Set during render so the very first queries below already carry the token.
  if (isSignedIn) setTokenGetter(() => getToken());

  useEffect(() => {
    if (lastUser.current !== undefined && lastUser.current !== userId) {
      queryClient.clear();
      // offline copies of API responses belong to the previous person
      if ("caches" in window) caches.delete("spendlens-data-v1").catch(() => undefined);
    }
    lastUser.current = userId ?? null;
  }, [userId]);

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" data-testid="auth-loading">
        <span className="size-2 rounded-full bg-emerald-glow animate-pulse-dot" />
      </div>
    );
  }
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  return <>{children}</>;
}
