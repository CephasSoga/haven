import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "system" | "light" | "dark" | "paper" | "mist" | "rose" | "midnight" | "forest" | "black";

/** Every theme, with the colours its preview shows (and the window bar takes). */
export const THEMES: { id: Exclude<Theme, "system">; label: string; dark: boolean; canvas: string; surface: string; ink: string; accent: string; line: string }[] = [
  { id: "light", label: "Light", dark: false, canvas: "#f6f5f1", surface: "#ffffff", ink: "#1b1a17", accent: "#7c6cff", line: "#e7e4dc" },
  { id: "paper", label: "Paper", dark: false, canvas: "#f3ebdd", surface: "#fbf6ec", ink: "#2e2318", accent: "#b5623a", line: "#e1d4be" },
  { id: "mist", label: "Mist", dark: false, canvas: "#edf1f5", surface: "#ffffff", ink: "#15202b", accent: "#2f74d9", line: "#d9e0e8" },
  { id: "rose", label: "Rosé", dark: false, canvas: "#f8eeef", surface: "#fffafa", ink: "#2b1c20", accent: "#c9506f", line: "#ebd8db" },
  { id: "dark", label: "Dark", dark: true, canvas: "#0d0e11", surface: "#15171b", ink: "#f1efe9", accent: "#978bff", line: "#24272d" },
  { id: "midnight", label: "Midnight", dark: true, canvas: "#0a0f1f", surface: "#10172a", ink: "#e7ecf6", accent: "#7aa2ff", line: "#1e2943" },
  { id: "forest", label: "Forest", dark: true, canvas: "#0b130f", surface: "#111b16", ink: "#e5eee8", accent: "#6fcf97", line: "#1f2f28" },
  { id: "black", label: "Black", dark: true, canvas: "#000000", surface: "#0b0b0d", ink: "#f2f2f2", accent: "#a197ff", line: "#1c1c20" },
];

export type ReminderPrefs = {
  /** Minutes before an event starts; null turns event reminders off */
  events: number | null;
  /** When the planner has placed a task */
  tasks: boolean;
  /** The morning a bill is due */
  bills: boolean;
  /** The day before a subscription renews or a free trial ends */
  subscriptions: boolean;
  /** The morning something you follow in Releases comes out (missing in settings saved before it existed: on) */
  releases?: boolean;
};

export const DEFAULT_REMINDERS: ReminderPrefs = { events: 10, tasks: false, bills: true, subscriptions: true, releases: true };

type SettingsState = {
  name: string;
  theme: Theme;
  currency: string;
  weekStartsOn: 0 | 1;
  reminders: ReminderPrefs;
  /** Windows app: closing the window keeps Haven in the tray (missing in older settings: on) */
  runInBackground?: boolean;
  set: (patch: Partial<Omit<SettingsState, "set">>) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      name: "",
      theme: "system",
      currency: "EUR",
      weekStartsOn: 1,
      reminders: DEFAULT_REMINDERS,
      set: (patch) => set(patch),
    }),
    { name: "haven:settings", version: 1 },
  ),
);

export function applyTheme(theme: Theme) {
  // Auto follows the device: Light by day, Dark by night (or as the system says).
  const resolved = theme === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
  const t = THEMES.find((x) => x.id === resolved) ?? THEMES[0];
  const root = document.documentElement;
  root.classList.toggle("dark", t.dark);
  if (t.id === "light" || t.id === "dark") delete root.dataset.theme;
  else root.dataset.theme = t.id;
  // The browser's (and phone's) bar around the page.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.content = t.canvas;
    m.removeAttribute("media");
  });
}
