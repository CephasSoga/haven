// Stripe tells Haven when a subscription starts, renews, changes or ends; this keeps the plans table in step.
//
// Deploy without session checks (Stripe has no Haven session): supabase functions deploy stripe-webhook --no-verify-jwt
// In Stripe: Developers → Webhooks → add this function's URL, with the events
//   customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
// Secrets: STRIPE_WEBHOOK_SECRET (the endpoint's signing secret, whsec_…).

import { admin } from "../_shared/plans.ts";

const SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const enc = new TextEncoder();

/** Checks Stripe's signature (HMAC-SHA256 of "timestamp.payload"), so only Stripe can change plans. */
async function verified(payload: string, header: string | null) {
  if (!SECRET || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]).filter((p) => p.length === 2).map(([k, v]) => [k, v]));
  const signatures = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  // Refuse replays of old messages.
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signatures.some((s) => s.length === expected.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0);
}

type Subscription = {
  id: string;
  customer: string;
  status: string;
  metadata?: { user_id?: string };
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const payload = await req.text();
  if (!(await verified(payload, req.headers.get("Stripe-Signature")))) return new Response("bad signature", { status: 400 });

  const event = JSON.parse(payload) as { type: string; data: { object: Subscription } };
  if (!event.type.startsWith("customer.subscription.")) return new Response("ignored");
  const sub = event.data.object;

  // Who it's for: set on the subscription at checkout, or known from the customer.
  let userId = sub.metadata?.user_id;
  if (!userId) {
    const { data } = await admin.from("plans").select("user_id").eq("customer_id", sub.customer).maybeSingle();
    userId = data?.user_id;
  }
  if (!userId) {
    console.error("stripe-webhook: no Haven account for customer", sub.customer);
    return new Response("unknown customer");
  }

  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
  const { error } = await admin.from("plans").upsert(
    {
      user_id: userId,
      plan: "plus",
      status,
      source: "stripe",
      customer_id: sub.customer,
      renews_at: end ? new Date(end * 1000).toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  // The account was deleted (deleting it also deletes the Stripe customer, which sends this event): nothing to keep.
  if (error?.code === "23503") return new Response("account deleted");
  if (error) {
    console.error("stripe-webhook", error.message);
    // Stripe tries again later.
    return new Response("db error", { status: 500 });
  }
  return new Response("ok");
});
