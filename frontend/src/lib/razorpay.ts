// Loads Razorpay Standard Checkout once and opens it; resolves with the signed result or null if closed.
import type { BillingOrder, BillingVerifyIn } from "@/lib/types";

interface RazorpayResponse { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
interface RazorpayInstance { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void }
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

let loading: Promise<RazorpayCtor> | null = null;

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay did not load")));
    s.onerror = () => { loading = null; reject(new Error("Could not reach Razorpay. Check your connection and try again.")); };
    document.body.appendChild(s);
  });
  return loading;
}

export async function openCheckout(order: BillingOrder): Promise<BillingVerifyIn | null> {
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: "SpendLens",
      description: order.name,
      image: `${window.location.origin}/icon-192.png`,
      prefill: { name: order.prefill_name, email: order.prefill_email },
      theme: { color: "#10B981" },
      handler: (r: RazorpayResponse) => resolve({
        razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature,
      }),
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on("payment.failed", (r) => reject(new Error(r.error?.description || "The payment failed. No money was taken.")));
    rzp.open();
  });
}
