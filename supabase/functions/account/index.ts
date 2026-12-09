// Deleting a Haven account, for good. Called from Settings → Account → Delete account, after the person has typed
// their password again.
//
// POST { action: "delete" } with the person's session token → { deleted: true }
//   1. Their Stripe customer is deleted, which ends any Haven Plus subscription at once (no more charges) and removes
//      their saved card. Stripe keeps its own record of past payments, as tax law requires.
//   2. Their book files are removed from storage.
//   3. The account itself is deleted; their synced data, plan and usage rows go with it (on delete cascade).
// If the subscription can't be ended, nothing is deleted, so no one keeps paying for an account that's gone.
//
// Secrets: none of its own (STRIPE_SECRET_KEY, when payments are set up, is shared with billing).

import { admin, caller, cors, json, planOf } from "../_shared/plans.ts";

const STRIPE = Deno.env.get("STRIPE_SECRET_KEY");
const BUCKETS = ["books"];

/** Every file under the person's folder in a bucket (files may sit in sub-folders). */
async function filesOf(bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset });
    if (error) throw new Error(`${bucket}: ${error.message}`);
    for (const item of data ?? []) {
      const path = `${folder}/${item.name}`;
      // Folders have no id.
      if (item.id) out.push(path);
      else out.push(...(await filesOf(bucket, path)));
    }
    if (!data || data.length < 1000) return out;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  if (action !== "delete") return json({ error: "bad_request" }, 400);

  try {
    // 1. End payments first.
    const { customerId, source } = await planOf(user.id);
    if (customerId && source !== "play") {
      if (!STRIPE) return json({ error: "service", message: "Payments aren't reachable right now, so your subscription couldn't be ended. Nothing was deleted." }, 503);
      const res = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${STRIPE}` } });
      // Already gone is fine.
      if (!res.ok && res.status !== 404) {
        console.error("account: stripe", res.status, (await res.text()).slice(0, 300));
        return json({ error: "service", message: "Your subscription couldn't be ended, so nothing was deleted. Try again in a moment." }, 502);
      }
    }

    // 2. Files.
    for (const bucket of BUCKETS) {
      const paths = await filesOf(bucket, user.id);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw new Error(`${bucket}: ${error.message}`);
      }
    }

    // 3. The account, and with it every row that belongs to it.
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw new Error(error.message);
    console.log("account deleted", user.id);
    return json({ deleted: true });
  } catch (e) {
    console.error("account", e);
    return json({ error: "service", message: "Your account couldn't be deleted completely. Try again, or write to support." }, 502);
  }
});
