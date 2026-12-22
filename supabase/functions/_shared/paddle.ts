// Paddle, which sells Haven Plus (it's the seller on the receipt, and handles cards, tax and invoices).
// Shared by the billing, account, plan and paddle-webhook functions.
//
// Secrets: PADDLE_API_KEY (pdl_sdbx_… for the sandbox, pdl_live_… for real payments), PADDLE_PRICE_ID (the monthly
// Plus price, pri_…). The key decides which of the two Haven talks to, so they can't be mixed up.

const KEY = Deno.env.get("PADDLE_API_KEY") ?? "";
export const PRICE = Deno.env.get("PADDLE_PRICE_ID") ?? "";
const API = Deno.env.get("PADDLE_API_URL") ?? (KEY.startsWith("pdl_live_") ? "https://api.paddle.com" : "https://sandbox-api.paddle.com");

/** Whether Haven Plus can be bought. */
export const PADDLE_READY = !!KEY && !!PRICE;

/** A customer known to Paddle. Rows from Haven's Stripe trial hold a Stripe id (cus_…), which Paddle doesn't know. */
export const isPaddleCustomer = (id: string | null | undefined): id is string => !!id?.startsWith("ctm_");

export class PaddleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** A call to Paddle's API; returns the answer's `data`. */
// deno-lint-ignore no-explicit-any
export async function paddle(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Paddle-Version": "1", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new PaddleError(out?.error?.detail ?? `Paddle answered ${res.status}`, res.status, out?.error?.code);
  return out?.data;
}

/** The Paddle customer for an email address: a new one, or the one Paddle already has. */
export async function customerFor(email: string): Promise<string> {
  try {
    return (await paddle("POST", "customers", { email })).id;
  } catch (e) {
    if (!(e instanceof PaddleError) || e.code !== "customer_already_exists") throw e;
    const found = await paddle("GET", `customers?${new URLSearchParams({ email, status: "active,archived" })}`);
    const c = found?.[0];
    if (!c) throw e;
    // An archived customer can't buy until it's active again.
    if (c.status === "archived") await paddle("PATCH", `customers/${c.id}`, { status: "active" });
    return c.id;
  }
}

/** Cancels every running subscription a customer has, at once: no more charges. */
export async function endSubscriptions(customerId: string) {
  const subs = await paddle("GET", `subscriptions?${new URLSearchParams({ customer_id: customerId, status: "active,trialing,past_due,paused", per_page: "200" })}`);
  for (const s of subs ?? []) await paddle("POST", `subscriptions/${s.id}/cancel`, { effective_from: "immediately" });
}
