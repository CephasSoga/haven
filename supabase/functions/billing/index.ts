// Haven Plus through Stripe: a checkout page to subscribe, and Stripe's billing page to change or cancel.
//
// POST { action: "checkout" | "portal", returnUrl? } with the person's session token → { url } to open in the browser.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_ID (the Plus price, e.g. monthly), BILLING_RETURN_URL (a page on your website
// that says "You're all set — go back to Haven"; used when the app can't give one of its own).

import { admin, caller, cors, json, planOf } from "../_shared/plans.ts";

const SECRET = Deno.env.get("STRIPE_SECRET_KEY");
const PRICE = Deno.env.get("STRIPE_PRICE_ID");
const RETURN = Deno.env.get("BILLING_RETURN_URL");

/** A call to Stripe's API, with parameters form-encoded as it expects. */
async function stripe(path: string, params: Record<string, string>) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out?.error?.message ?? `Stripe answered ${res.status}`);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!SECRET || !PRICE) return json({ error: "not_configured" }, 503);

  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);
  const { action, returnUrl } = (await req.json().catch(() => ({}))) as { action?: string; returnUrl?: string };
  // Only web pages: the app passes its own address when it runs in a browser, and nothing otherwise.
  const back = returnUrl && /^https:\/\//.test(returnUrl) ? returnUrl : RETURN;
  if (!back) return json({ error: "not_configured", message: "Set BILLING_RETURN_URL." }, 503);

  try {
    const current = await planOf(user.id);
    if (action === "portal") {
      if (!current.customerId) return json({ error: "no_subscription" }, 400);
      const session = await stripe("billing_portal/sessions", { customer: current.customerId, return_url: back });
      return json({ url: session.url });
    }
    if (action !== "checkout") return json({ error: "bad_request" }, 400);
    if (current.plan === "plus") return json({ error: "already_plus" }, 409);

    // One Stripe customer per Haven account, remembered on the plan row.
    let customer = current.customerId;
    if (!customer) {
      const c = await stripe("customers", { email: user.email ?? "", "metadata[user_id]": user.id });
      customer = c.id as string;
      await admin.from("plans").upsert({ user_id: user.id, customer_id: customer, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    }
    const session = await stripe("checkout/sessions", {
      mode: "subscription",
      customer: customer!,
      client_reference_id: user.id,
      "line_items[0][price]": PRICE,
      "line_items[0][quantity]": "1",
      "subscription_data[metadata][user_id]": user.id,
      allow_promotion_codes: "true",
      success_url: back,
      cancel_url: back,
    });
    return json({ url: session.url });
  } catch (e) {
    console.error("billing", e);
    return json({ error: "service", message: e instanceof Error ? e.message : String(e) }, 502);
  }
});
