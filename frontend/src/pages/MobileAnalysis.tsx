import { useAuth } from "@clerk/react";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";

function AnalysisSession() {
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let generation = 0;
    let loaded = false;
    function lock(message: string) {
      generation++;
      loaded = false;
      setHtml("");
      setVisible(false);
      setError(message);
    }
    async function verify() {
      if (document.hidden) return;
      if (!navigator.onLine) { lock("Connect to the internet to open mobile analysis."); return; }
      const request = ++generation;
      try {
        if (loaded) {
          await apiGet("/me");
        } else {
          const workspace = await apiGet<{ html: string }>("/mobile/workspace");
          if (generation !== request) return;
          setHtml(workspace.html);
          loaded = true;
        }
        if (generation === request) { setError(""); setVisible(true); }
      } catch (e) {
        if (generation === request) lock(errorMessage(e));
      }
    }
    const offline = () => lock("Connect to the internet to reopen mobile analysis.");
    // Keep a file-picker round trip intact while rechecking access before showing the frame.
    const visibility = () => {
      if (document.hidden) { generation++; setVisible(false); } else void verify();
    };
    const pageHide = () => lock("");
    void verify();
    const timer = window.setInterval(verify, 60000);
    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", verify);
    window.addEventListener("online", verify);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      generation++;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", verify);
      window.removeEventListener("online", verify);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [attempt]);

  if (error) return <div role="alert"><p>{error}</p><button className="underline" onClick={() => setAttempt(n => n + 1)}>Try again</button></div>;
  return <>
    {!visible && <p role="status">Checking your workspace access…</p>}
    {html && <iframe hidden={!visible} title="SpendLens mobile analysis" sandbox="allow-scripts" srcDoc={html}
      className="w-full rounded-md border border-line" style={{height: "80dvh"}} />}
  </>;
}

export default function MobileAnalysis() {
  const { isSignedIn, sessionId } = useAuth();
  return isSignedIn && sessionId ? <AnalysisSession key={sessionId} /> : null;
}
