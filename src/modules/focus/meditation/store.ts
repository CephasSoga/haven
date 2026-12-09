import { create } from "zustand";
import { persist } from "zustand/middleware";
import { addDays, startOfDay } from "date-fns";
import { dayKey } from "@/lib/dates";
import { uid } from "@/lib/utils";
import { fromMinutes, toMinutes, useCalendar } from "@/modules/calendar/store";
import type { Mix } from "../sound";
import type { Lang } from "./scripts";

export type Kind = "breathe" | "timer" | "guided";

/** A meditation you did. */
export type Sitting = {
  id: string;
  kind: Kind;
  /** The pattern or guided session, or "timer" */
  ref: string;
  name: string;
  start: number;
  minutes: number;
  /** 1 (tense) … 5 (serene) */
  moodBefore?: number;
  moodAfter?: number;
  note?: string;
};

export const MOODS = [
  { value: 1, en: "Tense", fr: "Tendu" },
  { value: 2, en: "Uneasy", fr: "Agité" },
  { value: 3, en: "Okay", fr: "Ça va" },
  { value: 4, en: "Calm", fr: "Calme" },
  { value: 5, en: "Serene", fr: "Serein" },
];

export type AmbienceId = "silence" | "rain" | "waves" | "forest" | "stream" | "night" | "ambient" | "piano";

export const AMBIENCES: { id: AmbienceId; label: string; mix: Mix }[] = [
  { id: "silence", label: "Silence", mix: {} },
  { id: "rain", label: "Rain", mix: { rain: 0.5 } },
  { id: "waves", label: "Waves", mix: { waves: 0.55 } },
  { id: "stream", label: "Stream", mix: { stream: 0.5 } },
  { id: "forest", label: "Forest", mix: { birds: 0.35, stream: 0.3, wind: 0.15 } },
  { id: "night", label: "Night", mix: { crickets: 0.4, wind: 0.15 } },
  { id: "ambient", label: "Ambient", mix: { drift: 0.55 } },
  { id: "piano", label: "Piano", mix: { piano: 0.45 } },
];

type Prefs = {
  /** Minutes a day */
  goal: number;
  lang: Lang;
  /** Spoken guidance (and breathing words) */
  voice: boolean;
  /** Which voice speaks, per language: a natural on-device voice (Piper id), or "device" for the system's own. Absent: the first natural one. */
  speaker?: Partial<Record<Lang, string>>;
  /** Soft rising and falling tones while breathing */
  tones: boolean;
  /** A small vibration at each change of breath (phones) */
  vibrate: boolean;
  ambience: AmbienceId;
  volume: number;
  timerMinutes: number;
  /** Bell every so many minutes in a timed sitting (0: none) */
  interval: number;
  breathMinutes: number;
  /** A daily reminder, as a repeating Calendar event */
  reminder?: { time: string; eventId?: string };
};

type MeditationState = Prefs & {
  sittings: Sitting[];
  set: (p: Partial<Prefs>) => void;
  add: (s: Omit<Sitting, "id">) => string;
  update: (id: string, patch: Partial<Sitting>) => void;
  remove: (id: string) => void;
};

export const useMeditation = create<MeditationState>()(
  persist(
    (set) => ({
      sittings: [],
      goal: 10,
      lang: typeof navigator !== "undefined" && navigator.language.startsWith("fr") ? "fr" : "en",
      voice: true,
      tones: true,
      vibrate: true,
      ambience: "silence",
      volume: 0.5,
      timerMinutes: 10,
      interval: 0,
      breathMinutes: 3,
      set,
      add: (s) => {
        const id = uid();
        set((st) => ({ sittings: [{ ...s, id }, ...st.sittings] }));
        return id;
      },
      update: (id, patch) => set((st) => ({ sittings: st.sittings.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      remove: (id) => set((st) => ({ sittings: st.sittings.filter((x) => x.id !== id) })),
    }),
    { name: "haven:meditation", version: 1 },
  ),
);

/* ---------- Numbers ---------- */

export function minutesByDay(sittings: Sitting[]) {
  const by = new Map<string, number>();
  for (const s of sittings) by.set(dayKey(new Date(s.start)), (by.get(dayKey(new Date(s.start))) ?? 0) + s.minutes);
  return by;
}

/** The last `n` days, oldest first. */
export function lastDays(sittings: Sitting[], n: number, now = new Date()) {
  const by = minutesByDay(sittings);
  return Array.from({ length: n }, (_, i) => {
    const d = addDays(startOfDay(now), i - n + 1);
    return { day: d, minutes: by.get(dayKey(d)) ?? 0 };
  });
}

/** Days in a row with a sitting, counting today only once it has one. */
export function streak(sittings: Sitting[], now = new Date()) {
  const by = minutesByDay(sittings);
  let d = startOfDay(now);
  if (!by.get(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (by.get(dayKey(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/* ---------- The daily reminder ---------- */

/** Puts a daily "Meditate" on the Calendar (its event reminder does the reminding); `null` takes it off. */
export function setReminder(time: string | null) {
  const cal = useCalendar.getState();
  const { reminder, goal, set } = useMeditation.getState();
  const old = reminder?.eventId && cal.events.find((e) => e.id === reminder.eventId);
  if (!time) {
    if (old) cal.remove(old.id);
    set({ reminder: undefined });
    return;
  }
  const draft = {
    title: "Meditate",
    date: dayKey(new Date()),
    start: time,
    end: fromMinutes(Math.min(toMinutes(time) + Math.max(5, goal), 23 * 60 + 59)),
    color: "teal",
    repeat: "daily" as const,
    notes: "A few quiet minutes: Focus → Meditate.",
  };
  if (old) {
    cal.save({ ...draft, id: old.id, date: old.date });
    set({ reminder: { time, eventId: old.id } });
    return;
  }
  const before = new Set(cal.events.map((e) => e.id));
  cal.save(draft);
  set({ reminder: { time, eventId: useCalendar.getState().events.find((e) => !before.has(e.id))?.id } });
}
