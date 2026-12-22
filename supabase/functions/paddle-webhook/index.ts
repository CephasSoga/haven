// Paddle tells Haven when a subscription starts, renews, changes or ends; this keeps the plans table in step.
//
// Deploy without session checks (Paddle has no Haven session): supabase functions deploy paddle-webhook --no-verify-jwt
// In Paddle: Developer tools → Notifications → new destination with this function's URL, and every subscription.* event.
// Secrets: PADDLE_WEBHOOK_SECRET (the destination's secret key, pdl_ntfset_…).

import { admin } from "../_shared/plans.ts";

const SECRET = Deno.env.get("PADDLE_WEBHOOK_SECRET") ?? "";
const enc = new TextEncoder();

/** Checks Paddle's signature (HMAC-SHA256 of "timestamp:payload"), so only Paddle can change plans. */
async function verified(payload: string, header: string | null) {
  if (!SECRET || !header) return false;
  const parts = header.split(";").map((p) => p.trim());
  const ts = parts.find((p) => p.startsWith("ts="))?.slice(3) ?? "";
  // More than one while the secret is being replaced.
  const signatures = parts.filter((p) => p.startsWith("h1=")).map((p) => p.slice(3));
  // Refuse replays of old messages.
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 60) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}:${payload}`)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signatures.some((s) => s.length === expected.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0);
}

type Subscription = {
  id: string;
  customer_id: string;
  status: string;
  custom_data?: { user_id?: string } | null;
  next_billed_at?: string | null;
  current_billing_period?: { ends_at?: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const payload = await req.text();
  if (!(await verified(payload, req.headers.get("Paddle-Signature")))) return new Response("bad signature", { status: 400 });

  const event = JSON.parse(payload) as { event_type: string; occurred_at: string; data: Subscription };
  if (!event.event_type.startsWith("subscription.")) return new Response("ignored");
  const sub = event.data;

  // Who it's for: set on the transaction at checkout, or known from the customer.
  let userId = sub.custom_data?.user_id;
  if (!userId) {
    const { data, error } = await admin.from("plans").select("user_id").eq("customer_id", sub.customer_id).limit(1).maybeSingle();
    if (error) {
      console.error("paddle-webhook", error.message);
      return new Response("db error", { status: 500 });
    }
    userId = data?.user_id;
  }
  if (!userId) {
    console.error("paddle-webhook: no Haven account for customer", sub.customer_id);
    return new Response("unknown customer");
  }

  // Cancelled (or paused) from the end of the period: Plus stays on until then.
  const change = sub.scheduled_change && ["cancel", "pause"].includes(sub.scheduled_change.action) ? sub.scheduled_change : null;
  const { error } = await admin.rpc("record_subscription", {
    p_user: userId,
    p_status: sub.status,
    p_source: "paddle",
    p_customer: sub.customer_id,
    p_subscription: sub.id,
    p_renews: change?.effective_at ?? sub.next_billed_at ?? sub.current_billing_period?.ends_at ?? null,
    p_ending: !!change,
    p_event: event.occurred_at,
  });
  // The account was deleted (which also cancels its subscription, and that sends this event): nothing to keep.
  if (error?.code === "23503") return new Response("account deleted");
  if (error) {
    console.error("paddle-webhook", error.message);
    // Paddle tries again later.
    return new Response("db error", { status: 500 });
  }
  return new Response("ok");
});
