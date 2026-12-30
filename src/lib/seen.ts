import { create } from "zustand";
import { persist } from "zustand/middleware";

/** What you've closed for good (team messages, the year recap's card), the same on all your devices. */
export const useSeen = create<{ ids: Record<string, number> }>()(persist(() => ({ ids: {} }), { name: "haven:seen", version: 1 }));

const KEEP = 200;
export function markSeen(id: string) {
  useSeen.setState((s) => ({
    ids: Object.fromEntries(
      Object.entries({ ...s.ids, [id]: Date.now() })
        .sort((a, b) => b[1] - a[1])
        .slice(0, KEEP),
    ),
  }));
}
