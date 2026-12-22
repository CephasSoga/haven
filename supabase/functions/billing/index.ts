// Haven Plus through Paddle: a checkout to subscribe, and Paddle's customer portal to change the card or cancel.
//
// POST { action: "checkout" | "portal" } with the person's session token → { url } to open in the browser.
// The checkout address is Haven's own payment page (pay.html, set as the default payment link in Paddle), which opens
// Paddle's checkout for the transaction made here.
//
// Secrets: PADDLE_API_KEY, PADDLE_PRICE_ID (see _shared/paddle.ts).

import { customerFor, isPaddleCustomer, paddle, PADDLE_READY, PRICE } from "../_shared/paddle.ts";
import { admin, caller, cors, json, planOf } from "../_shared/plans.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!PADDLE_READY) return json({ error: "not_configured" }, 503);

  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };

  try {
    const current = await planOf(user.id);
    if (action === "portal") {
      if (!isPaddleCustomer(current.customerId)) return json({ error: "no_subscription" }, 400);
      const session = await paddle("POST", `customers/${current.customerId}/portal-sessions`, {});
      return json({ url: session.urls.general.overview });
    }
    if (action !== "checkout") return json({ error: "bad_request" }, 400);
    if (current.plan === "plus") return json({ error: "already_plus" }, 409);
    if (!user.email) return json({ error: "bad_request", message: "Your account needs an email address to subscribe." }, 400);

    // One Paddle customer per Haven account, remembered on the plan row.
    let customer = current.customerId;
    if (!isPaddleCustomer(customer)) {
      customer = await customerFor(user.email);
      const { error } = await admin.from("plans").upsert({ user_id: user.id, customer_id: customer, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw new Error(error.message);
    }
    // Paddle copies custom_data to the subscription, so its messages say which Haven account it's for.
    const tx = await paddle("POST", "transactions", {
      items: [{ price_id: PRICE, quantity: 1 }],
      customer_id: customer,
      custom_data: { user_id: user.id },
    });
    if (!tx?.checkout?.url) return json({ error: "not_configured", message: "Set the default payment link in Paddle." }, 503);
    return json({ url: tx.checkout.url });
  } catch (e) {
    console.error("billing", e);
    return json({ error: "service", message: e instanceof Error ? e.message : String(e) }, 502);
  }
});
