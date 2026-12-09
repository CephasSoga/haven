import { useEffect } from "react";
import { create } from "zustand";
import { breathTone, chime, playMix, stopMix } from "../sound";
import { GUIDED, PATTERNS, STEP_WORDS, type BreathStep, type Lang } from "./scripts";
import { AMBIENCES, useMeditation, type Kind, type Sitting } from "./store";
import { canUseNaturalVoice, forgetNaturalVoice, MEDITATION_VOICES, sayNatural, stopNatural } from "./natural";

/*
 * A meditation in progress. Its clock lives here, so it carries on while you look at something else in
 * Haven: the bells, the voice, the breathing cues and the background sound all keep going.
 */

export type Run = {
  kind: Kind;
  ref: string;
  name: string;
  /** Seconds of meditation */
  length: number;
  /** Seconds to settle in before it starts */
  settle: number;
  startedAt: number;
  pausedAt: number | null;
  /** Milliseconds spent paused */
  pausedFor: number;
  moodBefore?: number;
  lang: Lang;
};

/** What the screen shows, kept current by the engine. */
type Live = {
  run: Run | null;
  /** Seconds into the meditation (negative while settling in) */
  elapsed: number;
  /** Breathing: the current step, its length, and when it began (seconds into the meditation) */
  step: { kind: BreathStep; length: number; at: number } | null;
  /** Guided: the words being said */
  words: string | null;
  /** A sitting that has just ended, waiting for "how do you feel now?" */
  finished: Omit<Sitting, "id"> | null;
};

export const useLive = create<Live>()(() => ({ run: null, elapsed: 0, step: null, words: null, finished: null }));

const elapsedOf = (r: Run, now = Date.now()) => (now - r.startedAt - r.pausedFor - (r.pausedAt ? now - r.pausedAt : 0)) / 1000 - r.settle;

export function startMeditation(r: Omit<Run, "startedAt" | "pausedAt" | "pausedFor">) {
  useLive.setState({ run: { ...r, startedAt: Date.now(), pausedAt: null, pausedFor: 0 }, elapsed: -r.settle, step: null, words: null, finished: null });
}

export function pauseMeditation() {
  const { run } = useLive.getState();
  if (run && !run.pausedAt) useLive.setState({ run: { ...run, pausedAt: Date.now() } });
  synth?.cancel();
  stopNatural();
}

export function resumeMeditation() {
  const { run } = useLive.getState();
  if (run?.pausedAt) useLive.setState({ run: { ...run, pausedFor: run.pausedFor + (Date.now() - run.pausedAt), pausedAt: null } });
}

/** Ends it now: a minute or more counts as a sitting. */
export function endMeditation() {
  const { run } = useLive.getState();
  if (!run) return;
  const done = Math.max(0, Math.min(run.length, elapsedOf(run)));
  finish(run, done, false);
}

function finish(run: Run, seconds: number, completed: boolean) {
  synth?.cancel();
  forgetNaturalVoice();
  if (completed) chime("bowl");
  const minutes = Math.round(seconds / 60);
  useLive.setState({
    run: null,
    step: null,
    words: null,
    finished: minutes >= 1 ? { kind: run.kind, ref: run.ref, name: run.name, start: run.startedAt + run.settle * 1000, minutes, moodBefore: run.moodBefore } : null,
  });
}

export const clearFinished = () => useLive.setState({ finished: null });

/* ---------- Voice ---------- */

const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
export const canSpeak = () => !!synth || canUseNaturalVoice();

/** The natural voice chosen for a language, or null for the device's own voice. */
export function speakerFor(lang: Lang): string | null {
  const chosen = useMeditation.getState().speaker?.[lang];
  if (chosen === "device" || !canUseNaturalVoice()) return null;
  return MEDITATION_VOICES[lang].find((v) => v.id === chosen)?.id ?? MEDITATION_VOICES[lang][0]?.id ?? null;
}

/** Everything a meditation will say, in order: what the natural voice prepares ahead. */
export function sentencesOf(kind: Kind, ref: string, lang: Lang): string[] {
  if (kind === "guided") return (GUIDED.find((g) => g.id === ref)?.steps ?? []).map(([, en, fr]) => (lang === "fr" ? fr : en));
  if (kind === "breathe") return [...new Set((Object.keys(STEP_WORDS) as BreathStep[]).filter((k) => k !== "rest").map((k) => STEP_WORDS[k][lang]))];
  return [];
}

function say(text: string, lang: Lang) {
  if (!useMeditation.getState().voice) return;
  const natural = speakerFor(lang);
  if (natural && sayNatural(natural, text, Math.min(1, useMeditation.getState().volume + 0.45))) return;
  if (!synth) return;
  const u = new SpeechSynthesisUtterance(text);
  const code = lang === "fr" ? "fr" : "en";
  // A calm voice: the system's best in that language (natural / online ones first).
  const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(code));
  u.voice = voices.find((v) => /natural|online|neural/i.test(v.name)) ?? voices[0] ?? null;
  u.lang = lang === "fr" ? "fr-FR" : "en-US";
  u.rate = 0.88;
  u.pitch = 0.95;
  u.volume = 0.9;
  synth.speak(u);
}

/* ---------- The engine ---------- */

/** The screen stays on during a sitting (where the device allows it). */
let wake: { release: () => Promise<void> } | null = null;
async function keepAwake(on: boolean) {
  try {
    if (on && !wake && "wakeLock" in navigator) wake = await (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
    if (!on && wake) {
      await wake.release();
      wake = null;
    }
  } catch {
    /* not allowed here: fine */
  }
}

/** Runs for the whole app (mounted next to the Focus engine). */
export function useMeditationEngine() {
  const run = useLive((s) => s.run);
  const ambience = useMeditation((s) => s.ambience);
  const volume = useMeditation((s) => s.volume);
  const active = !!run;
  const paused = !!run?.pausedAt;

  // Background sound while it runs (and not while paused).
  useEffect(() => {
    if (!active) return;
    if (paused) {
      stopMix();
      return;
    }
    const mix = AMBIENCES.find((a) => a.id === ambience)?.mix ?? {};
    if (Object.keys(mix).length) playMix(mix, volume, 10);
    else stopMix();
  }, [active, paused, ambience, volume]);

  useEffect(() => {
    if (!active) return;
    void keepAwake(true);
    return () => {
      stopMix();
      void keepAwake(false);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    let lastStep = -1;
    let lastSecond = -1;
    let spoken = 0;
    let started = false;
    const tick = () => {
      const r = useLive.getState().run;
      if (!r) return;
      const prefs = useMeditation.getState();
      const t = elapsedOf(r);
      if (r.pausedAt) return;
      if (t >= 0 && !started) {
        started = true;
        if (r.kind !== "breathe") chime("bowl");
      }
      if (t >= r.length) {
        finish(r, r.length, true);
        return;
      }
      const patch: Partial<Live> = { elapsed: t };
      if (r.kind === "breathe" && t >= 0) {
        const p = PATTERNS.find((x) => x.id === r.ref) ?? PATTERNS[0];
        const cycle = p.steps.reduce((n, [, s]) => n + s, 0);
        let into = t % cycle;
        const round = Math.floor(t / cycle);
        let i = 0;
        while (into >= p.steps[i][1]) into -= p.steps[i++][1];
        const index = round * p.steps.length + i;
        if (index !== lastStep) {
          lastStep = index;
          const [kind, length] = p.steps[i];
          patch.step = { kind, length, at: t - into };
          if (prefs.tones) breathTone(kind, length, prefs.volume + 0.3);
          if (prefs.vibrate && kind !== "rest") navigator.vibrate?.(kind === "hold" ? 30 : 60);
          // The words, for the first rounds; after that the tones and the circle are enough.
          if (round < 3 && kind !== "rest") say(STEP_WORDS[kind][r.lang], r.lang);
        }
      }
      if (r.kind === "timer" && t >= 0 && prefs.interval > 0) {
        const s = Math.floor(t);
        if (s !== lastSecond && s > 0 && s % (prefs.interval * 60) === 0 && r.length - s > 20) chime("bowl");
        lastSecond = s;
      }
      if (r.kind === "guided" && t >= 0) {
        const g = GUIDED.find((x) => x.id === r.ref);
        while (g && spoken < g.steps.length && g.steps[spoken][0] <= t) {
          const [, en, fr] = g.steps[spoken++];
          const text = r.lang === "fr" ? fr : en;
          patch.words = text;
          say(text, r.lang);
        }
      }
      useLive.setState(patch);
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [active]);
}
