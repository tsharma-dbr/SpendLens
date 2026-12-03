// Loads Cashfree's JS SDK v3 once and sends the buyer to Cashfree's hosted checkout.
interface CashfreeInstance { checkout: (o: { paymentSessionId: string; redirectTarget: "_self" }) => Promise<unknown> }
type CashfreeFactory = (o: { mode: "sandbox" | "production" }) => CashfreeInstance;

let loading: Promise<CashfreeFactory> | null = null;

function loadSdk(): Promise<CashfreeFactory> {
  const w = window as unknown as { Cashfree?: CashfreeFactory };
  if (w.Cashfree) return Promise.resolve(w.Cashfree);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.async = true;
    s.onload = () => (w.Cashfree ? resolve(w.Cashfree) : reject(new Error("Cashfree did not load")));
    s.onerror = () => { loading = null; reject(new Error("Could not reach Cashfree. Check your connection and try again.")); };
    document.body.appendChild(s);
  });
  return loading;
}

export async function redirectToCashfree(sessionId: string, mode: "sandbox" | "production"): Promise<void> {
  const Cashfree = await loadSdk();
  await Cashfree({ mode }).checkout({ paymentSessionId: sessionId, redirectTarget: "_self" });
}
