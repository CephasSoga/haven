import { create } from "zustand";
import { inApp } from "@/lib/platform";
import { supabase, useAuth } from "@/lib/cloud";

/**
 * Your Haven plan (Free or Plus) and how much of this month's AI allowance you've used. Haven AI runs on Haven's
 * server with Haven's own keys: Free includes a small monthly allowance, Plus a large one. Everything that works on
 * this device stays free.
 */

export type PlanName = "free" | "plus";
export type PlanInfo = {
  plan: PlanName;
  status: string;
  source: string | null;
  renewsAt: string | null;
  /** Share of the month's AI allowance used, 0–1 */
  ai: number;
  /** Share of the month's transcription minutes used, 0–1 */
  audio: number;
  resetsAt: string;
  limits: Record<PlanName, { aiUsd: number; audioMinutes: number }>;
  billing: { stripe: boolean; price: string | null };
};

type PlanState = { info: PlanInfo | null; loading: boolean; error: string | null };
export const usePlan = create<PlanState>()(() => ({ info: null, loading: false, error: null }));

const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Sign-in is needed for Haven AI: it's what the allowance is counted against. */
export class SignedOut extends Error {
  constructor() {
    super("Sign in to your Haven account to use Haven AI.");
  }
}

/** Calls one of Haven's server functions as the signed-in person. */
export async function callFunction(name: string, init: { method?: string; body?: BodyInit; json?: unknown; signal?: AbortSignal } = {}) {
  if (!supabase || !base || !anon) throw new SignedOut();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new SignedOut();
  return fetch(`${base}/functions/v1/${name}`, {
    method: init.method ?? "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: anon, ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    signal: init.signal,
  });
}

/** After an AI request: the usage the server reported with its answer. */
export function noteUsage(u: { plan: PlanName; ai: number; audio: number; resetsAt: string } | undefined) {
  if (!u) return;
  usePlan.setState((s) => (s.info ? { info: { ...s.info, plan: u.plan, ai: u.ai, audio: u.audio, resetsAt: u.resetsAt } } : s));
}

export async function refreshPlan() {
  if (useAuth.getState().status !== "signed-in") return usePlan.setState({ info: null, loading: false, error: null });
  usePlan.setState({ loading: true, error: null });
  try {
    const res = await callFunction("plan", { method: "GET" });
    if (!res.ok) throw new Error(res.status === 404 ? "Haven AI isn't set up on the server yet." : `The server answered ${res.status}.`);
    usePlan.setState({ info: (await res.json()) as PlanInfo, loading: false });
  } catch (e) {
    usePlan.setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
  }
}

/** Keeps the plan current: on sign-in, and when you come back to Haven (say, after paying in the browser). */
export function startPlan() {
  let last = "";
  const check = () => {
    const { status, account } = useAuth.getState();
    const now = `${status}:${account?.id ?? ""}`;
    if (now !== last) {
      last = now;
      void refreshPlan();
    }
  };
  check();
  useAuth.subscribe(check);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refreshPlan());
}

async function open(url: string) {
  if (inApp) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else window.open(url, "_blank", "noopener");
}

/** Opens Stripe's checkout (to subscribe) or its billing page (to change or cancel). */
export async function openBilling(action: "checkout" | "portal") {
  const returnUrl = !inApp && location.protocol === "https:" ? location.href : undefined;
  const res = await callFunction("billing", { json: { action, returnUrl } });
  const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string; message?: string };
  if (!res.ok || !out.url) {
    if (out.error === "not_configured") throw new Error("Subscriptions aren't open yet.");
    if (out.error === "already_plus") throw new Error("You already have Haven Plus.");
    throw new Error(out.message ?? `Couldn't open the payment page (${res.status}).`);
  }
  await open(out.url);
}

/** "12 December" — when the monthly allowance starts again. */
export const resetDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" });
