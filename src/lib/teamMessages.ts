import { useEffect } from "react";
import { create } from "zustand";
import { supabase, useAuth } from "@/lib/cloud";
import { usePlan } from "@/lib/plan";
import { inApp, onAndroid } from "@/lib/platform";
import { useSeen } from "@/lib/seen";
import { useSync } from "@/lib/sync";

/*
 * Messages from the Haven team, written in the `messages` table in Supabase (supabase/messages.sql) and shown on the
 * Today page. No new version of the app is needed: a message appears when it starts, and goes when it ends, is
 * unpublished, or is closed. Closing it closes it on all your devices.
 */

export type TeamMessage = {
  id: string;
  title: string;
  body: string;
  link_label: string | null;
  /** https://… or a place in Haven, such as /recap */
  link_url: string | null;
  style: "card" | "popup";
  platform: "all" | "web" | "windows" | "android";
  audience: "everyone" | "free" | "plus";
};

const COLUMNS = "id,title,body,link_label,link_url,style,platform,audience";

const useMessages = create<{ messages: TeamMessage[] }>()(() => ({ messages: [] }));

const here = inApp ? (onAndroid ? "android" : "windows") : "web";

let asked = 0;
/** Looks for current messages. The database only returns published ones, within their dates. */
async function refresh() {
  if (!supabase || !navigator.onLine) return;
  const mine = ++asked;
  const { data, error } = await supabase.from("messages").select(COLUMNS).order("starts_at", { ascending: false }).limit(20);
  // Not worth bothering anyone about: what was there stays, and the next look may work.
  if (error || mine !== asked) return;
  useMessages.setState({ messages: data as TeamMessage[] });
}

/** The messages to show here and now, newest first. */
export function useTeamMessages(): TeamMessage[] {
  const accountId = useAuth((s) => (s.status === "signed-in" ? s.account?.id : undefined));
  const messages = useMessages((s) => s.messages);
  const seen = useSeen((s) => s.ids);
  const plan = usePlan((s) => s.info?.plan);
  // What was closed on another device arrives with the first sync: wait for it, so it doesn't flash up again here.
  const ready = useSync((s) => s.lastSync !== null || s.phase === "error" || s.phase === "offline");

  useEffect(() => {
    if (!accountId) return;
    const look = () => void refresh().catch(() => {});
    look();
    const timer = setInterval(look, 15 * 60_000);
    const visible = () => document.visibilityState === "visible" && look();
    document.addEventListener("visibilitychange", visible);
    return () => {
      asked++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      useMessages.setState({ messages: [] });
    };
  }, [accountId]);

  if (!accountId || !ready) return [];
  return messages.filter((m) => !seen[m.id] && (m.platform === "all" || m.platform === here) && (m.audience === "everyone" || m.audience === plan));
}
