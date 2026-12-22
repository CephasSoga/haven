// What the Free and Plus plans include, who's asking, and how much of this month's allowance they've used.
// Shared by the ai, transcribe, plan and billing functions.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";

export type Plan = "free" | "plus";

const num = (name: string, fallback: number) => {
  const v = Number(Deno.env.get(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

/**
 * Monthly allowances. AI is counted in what the AI service charges Haven (dollars), so a long meeting counts for
 * more than a quick question, whatever the model. Set these as function secrets to change them without a release.
 */
export const LIMITS: Record<Plan, { aiUsd: number; audioMinutes: number }> = {
  free: { aiUsd: num("FREE_AI_USD", 0.3), audioMinutes: num("FREE_AUDIO_MINUTES", 30) },
  plus: { aiUsd: num("PLUS_AI_USD", 5), audioMinutes: num("PLUS_AUDIO_MINUTES", 1200) },
};

export const month = () => new Date().toISOString().slice(0, 7);

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** The server's own connection: it can read and write every plan and usage row. */
export const admin: SupabaseClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** The signed-in person making the request, from their session token; null when there isn't a valid one. */
export async function caller(req: Request) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user;
}

/** A person's plan: Plus while a subscription is active (or in its grace period), Free otherwise. */
export async function planOf(userId: string): Promise<{ plan: Plan; status: string; source: string | null; renewsAt: string | null; ending: boolean; customerId: string | null }> {
  const { data } = await admin.from("plans").select("plan, status, source, renews_at, ending, customer_id").eq("user_id", userId).maybeSingle();
  const active = data && data.plan === "plus" && ["active", "trialing", "past_due"].includes(data.status);
  return { plan: active ? "plus" : "free", status: data?.status ?? "active", source: data?.source ?? null, renewsAt: data?.renews_at ?? null, ending: data?.ending ?? false, customerId: data?.customer_id ?? null };
}

export async function usageOf(userId: string) {
  const { data } = await admin.from("ai_usage").select("cost_micros, requests, audio_seconds").eq("user_id", userId).eq("month", month()).maybeSingle();
  return { costMicros: Number(data?.cost_micros ?? 0), requests: Number(data?.requests ?? 0), audioSeconds: Number(data?.audio_seconds ?? 0) };
}

/** How much of each allowance is used, from 0 to 1 (or a little over, as the last request isn't cut short). */
export function shares(plan: Plan, u: { costMicros: number; audioSeconds: number }) {
  const l = LIMITS[plan];
  return { ai: u.costMicros / (l.aiUsd * 1e6), audio: u.audioSeconds / (l.audioMinutes * 60) };
}

export async function record(userId: string, costMicros: number, audioSeconds = 0) {
  const { error } = await admin.rpc("record_ai_use", { p_user: userId, p_month: month(), p_cost: Math.round(costMicros), p_audio: Math.round(audioSeconds) });
  if (error) console.error("record_ai_use", error.message);
}

/** When the month's allowance resets: the first of next month, UTC. */
export function resetsAt() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
}
