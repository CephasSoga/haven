// The signed-in person's plan and this month's usage, for Settings and the app's AI features.
//
// GET → { plan, status, source, renewsAt, ending, ai, audio, resetsAt, limits, billing: { open, price } }
//   ai / audio: share of the month's allowance used (0–1). ending: Plus stops at renewsAt instead of renewing.
//   billing.open: whether Plus can be bought (billing.stripe says the same, for app versions from before Paddle).
//
// Secrets: PLUS_PRICE_LABEL (e.g. "$6 a month"), shown on the upgrade button.

import { PADDLE_READY } from "../_shared/paddle.ts";
import { caller, cors, json, LIMITS, planOf, resetsAt, shares, usageOf } from "../_shared/plans.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);
  const [p, used] = await Promise.all([planOf(user.id), usageOf(user.id)]);
  const s = shares(p.plan, used);
  return json({
    plan: p.plan,
    status: p.status,
    source: p.source,
    renewsAt: p.renewsAt,
    ending: p.ending,
    ai: s.ai,
    audio: s.audio,
    resetsAt: resetsAt(),
    limits: LIMITS,
    billing: { open: PADDLE_READY, stripe: PADDLE_READY, price: Deno.env.get("PLUS_PRICE_LABEL") ?? null },
  });
});
