import { useLayoutEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@clerk/react";
import { setTokenGetter } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

/** Signed-in gate for the workspace: wires Clerk's token into every API call and wipes
 *  cached data whenever the signed-in person changes. Signed-out visitors go to /sign-in. */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, sessionId, getToken } = useAuth();
  const location = useLocation();
  const [readyFor, setReadyFor] = useState<string | null>(null);
  useLayoutEffect(() => {
    queryClient.clear();
    setReadyFor(sessionId ?? null);
    return () => { queryClient.clear(); setTokenGetter(async () => null); };
  }, [sessionId]);
  useLayoutEffect(() => {
    setTokenGetter(isSignedIn ? () => getToken() : async () => null);
  }, [getToken, isSignedIn, sessionId]);

  if (!isLoaded || (isSignedIn && (!sessionId || readyFor !== sessionId))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" data-testid="auth-loading">
        <span className="size-2 rounded-full bg-emerald-glow animate-pulse-dot" />
      </div>
    );
  }
  if (!isSignedIn) return <Navigate to={location.pathname === "/mobile" ? "/sign-in?next=mobile" : "/sign-in"} replace />;
  return <>{children}</>;
}
