import { create } from "zustand";
import { loadPiper, NATURAL, piperSpeak } from "@/modules/library/voices";
import type { Lang } from "./scripts";

/**
 * A natural, human-sounding voice for meditations, made on this device with Piper (the same voices as the
 * Library's read-aloud). The voice is downloaded once (about 90 MB with its pronunciation data), then works
 * offline. Each sentence is prepared a little ahead of when it's needed; anything not ready in time is read by
 * the device's own voice instead.
 */

/** The natural voices for each language a meditation can be in; the first is the default. */
export const MEDITATION_VOICES: Record<Lang, { id: string; label: string }[]> = {
  fr: NATURAL.filter((v) => v.lang === "fr").map((v) => ({ id: v.id, label: v.label })),
  en: NATURAL.filter((v) => v.lang === "en").map((v) => ({ id: v.id, label: v.label })),
};

/** Unhurried: a little slower than reading speed. */
const SPEED = 0.85;

export const canUseNaturalVoice = () => typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && typeof AudioContext !== "undefined";

/** Getting the voice ready: shown on the Begin button. */
export const useNaturalVoice = create<{ preparing: boolean; progress: number; failed: boolean }>(() => ({ preparing: false, progress: 0, failed: false }));

type Clip = { audio: Float32Array; rate: number };
const clips = new Map<string, Clip>();
const pending = new Map<string, Promise<Clip | null>>();
let session = 0;
const keyOf = (voice: string, text: string) => `${voice}|${text}`;

function make(voice: string, text: string): Promise<Clip | null> {
  const key = keyOf(voice, text);
  const hit = clips.get(key);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(key);
  if (!p) {
    p = piperSpeak(text, voice, SPEED, "background")
      .then((c) => (clips.set(key, c), c))
      .catch(() => null)
      .finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

/**
 * Downloads the voice if needed and prepares the first sentence, then keeps preparing the rest in order in the
 * background. Resolves false if the voice isn't ready in reasonable time (offline the first time, a stalled
 * download): the meditation starts anyway with the device's voice, and the natural one takes over once it's ready.
 */
export async function prepareNaturalVoice(voice: string, sentences: string[]): Promise<boolean> {
  const mine = ++session;
  useNaturalVoice.setState({ preparing: true, progress: 0, failed: false });
  let lastNews = Date.now();
  let downloaded = 0;
  const first = (async () => {
    await loadPiper(
      voice,
      (p) => {
        lastNews = Date.now();
        if (p >= 1 && !downloaded) downloaded = Date.now();
        useNaturalVoice.setState({ progress: p });
      },
      "background",
    );
    downloaded ||= Date.now();
    if (sentences.length && !(await make(voice, sentences[0]))) throw new Error("no audio");
  })();
  // The rest, in order, even if we stopped waiting for the first.
  void first
    .then(async () => {
      for (const s of sentences.slice(1)) {
        if (mine !== session) return;
        await make(voice, s);
      }
    })
    .catch(() => undefined);
  // Don't keep anyone waiting: a download that stops moving for 20 s, or a voice that takes over a minute to warm up.
  let timer = 0;
  const giveUp = new Promise<"late">((resolve) => {
    timer = window.setInterval(() => {
      const now = Date.now();
      if (downloaded ? now - downloaded > 60_000 : now - lastNews > 20_000) resolve("late");
    }, 1000);
  });
  try {
    const result = await Promise.race([first.then(() => "ready" as const), giveUp]);
    if (result === "late") useNaturalVoice.setState({ failed: true });
    return result === "ready";
  } catch {
    useNaturalVoice.setState({ failed: true });
    return false;
  } finally {
    clearInterval(timer);
    useNaturalVoice.setState({ preparing: false });
  }
}

/** The voice's model file, where the voice worker keeps it once downloaded (same address as the worker uses). */
const modelUrl = (voice: string) => {
  const [locale, speaker, quality] = voice.split("-");
  return `https://huggingface.co/rhasspy/piper-voices/resolve/main/${locale.split("_")[0]}/${locale}/${speaker}/${quality}/${voice}.onnx`;
};

/**
 * Loading a downloaded voice takes a while (tens of seconds on a phone), so it starts as soon as the Meditate tab
 * opens, if the voice is already on this device. Nothing is downloaded until you press Begin.
 */
export async function warmNaturalVoice(voice: string) {
  try {
    const cache = await caches.open("haven-voices");
    if (await cache.match(modelUrl(voice))) await loadPiper(voice, undefined, "background");
  } catch {
    /* not available here: it loads when you begin */
  }
}

/** Stops preparing sentences for a meditation that has ended. */
export function forgetNaturalVoice() {
  session++;
  stopNatural();
}

let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;

/** Says a sentence in the natural voice; false if it isn't ready (the caller falls back to the device's voice). */
export function sayNatural(voice: string, text: string, volume = 0.9): boolean {
  const clip = clips.get(keyOf(voice, text));
  if (!clip) return false;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    stopNatural();
    const buffer = ctx.createBuffer(1, clip.audio.length, clip.rate);
    buffer.copyToChannel(clip.audio as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(ctx.destination);
    src.start();
    playing = src;
    return true;
  } catch {
    return false;
  }
}

export function stopNatural() {
  try {
    playing?.stop();
  } catch {
    /* already ended */
  }
  playing = null;
}
