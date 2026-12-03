import { create } from "zustand";
import { persist } from "zustand/middleware";
import { because, inApp } from "@/lib/platform";
import { useAi } from "@/lib/ai";
import { useAuth } from "@/lib/cloud";
import { callFunction, noteUsage, resetDay } from "@/lib/plan";

/**
 * Cloud transcription for meetings. By default it's Haven's: each utterance goes to Haven's server, within your
 * plan's monthly minutes. You can use your own OpenAI or Groq key instead (stored on this device, audio straight to
 * the service), or keep everything on this device. When the cloud can't be used, lines are transcribed here.
 */

export type SttProvider = "haven" | "device" | "groq" | "openai";

export const STT_PROVIDERS: { id: SttProvider; label: string; hint: string; keyUrl?: string }[] = [
  { id: "haven", label: "Haven (with your account)", hint: "Accurate, and included in your plan's monthly minutes. Needs you to be signed in." },
  {
    id: "openai",
    label: "OpenAI (GPT Transcribe)",
    hint: "Recommended. The most accurate, especially with names, accents and mixed languages. Priced per minute of audio.",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  { id: "groq", label: "Groq (Whisper large v3 turbo)", hint: "Accurate and very cheap — about $0.04 per hour of speech.", keyUrl: "https://console.groq.com/keys" },
  { id: "device", label: "On this device", hint: "Private and free, but rough while you record — use “Improve transcript” afterwards." },
];

type SttState = {
  provider: SttProvider;
  /** Keys typed here before AI shared them; they now live with the AI settings (useAi) */
  keys: Partial<Record<Exclude<SttProvider, "device">, string>>;
  set: (patch: Partial<Pick<SttState, "provider" | "keys">>) => void;
};

export const useStt = create<SttState>()(
  persist(
    (set) => ({
      // Haven's while you're signed in; otherwise everything is transcribed on this device.
      provider: "haven",
      keys: {},
      set: (patch) => set(patch),
    }),
    {
      name: "haven:stt",
      version: 2,
      // Version 2 brought Haven's transcription: it replaces a service that had no key (which meant "on this device").
      migrate: (persisted, version) => {
        const s = persisted as SttState;
        if (version < 2 && s.provider !== "device" && s.provider !== "haven") {
          const keys = (JSON.parse(localStorage.getItem("haven:ai") ?? "{}").state?.keys ?? {}) as Record<string, string>;
          if (!keys[s.provider]?.trim()) return { ...s, provider: "haven" } as SttState;
        }
        return s;
      },
    },
  ),
);

/** The cloud service to use: Haven's while signed in, or your own when it has a key. */
export function cloudStt(): { provider: Exclude<SttProvider, "device">; key: string } | null {
  const { provider } = useStt.getState();
  if (provider === "device") return null;
  if (provider === "haven") return useAuth.getState().status === "signed-in" ? { provider, key: "" } : null;
  // The same OpenAI or Groq key as in Settings → AI.
  const key = useAi.getState().keys[provider]?.trim();
  return key ? { provider, key } : null;
}

/** The cloud service transcribing meetings right now, for showing on the page. */
export function useCloudStt() {
  const provider = useStt((s) => s.provider);
  const signedIn = useAuth((s) => s.status === "signed-in");
  const hasKey = useAi((s) => provider !== "device" && provider !== "haven" && !!s.keys[provider]?.trim());
  return (provider === "haven" && signedIn) || hasKey ? (provider as Exclude<SttProvider, "device">) : null;
}

/** Through Haven's server, counted against your plan's monthly minutes. */
async function viaHaven(audio: Float32Array, language: string, prompt: string) {
  const form = new FormData();
  form.append("file", toWav(audio), "speech.wav");
  form.append("language", language);
  if (prompt) form.append("prompt", prompt);
  let res: Response;
  try {
    res = await callFunction("transcribe", { body: form });
  } catch (e) {
    throw new SttError(`Couldn't reach Haven${because(e)} — some lines will be transcribed on this device.`);
  }
  const out = (await res.json().catch(() => ({}))) as { text?: string; error?: string; resetsAt?: string; usage?: Parameters<typeof noteUsage>[0] };
  if (res.status === 402)
    throw new SttError(`This month's transcription minutes are used${out.resetsAt ? ` (they start again on ${resetDay(out.resetsAt)})` : ""} — transcribing on this device.`);
  if (res.status === 401) throw new SttError("Sign in again to use Haven's transcription.");
  if (res.status === 429) throw new SttError("The transcription service is busy — some lines will be transcribed on this device.");
  if (!res.ok) throw new SttError(`Haven's transcription answered ${res.status}.`);
  noteUsage(out.usage);
  return (out.text ?? "").trim();
}

/** 16 kHz mono float samples → a 16-bit WAV file. */
export function toWav(audio: Float32Array, rate = 16_000) {
  const buf = new ArrayBuffer(44 + audio.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + audio.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, audio.length * 2, true);
  for (let i = 0; i < audio.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, audio[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

export class SttError extends Error {}

/** Checks the key with a second of silence (an empty transcript costs next to nothing). */
export const testStt = () => cloudTranscribe(new Float32Array(16_000), "en");

/**
 * Transcribes one utterance with the chosen service.
 * `language` is a two-letter code; `context` is the conversation just before, which helps with names and spelling.
 */
export async function cloudTranscribe(audio: Float32Array, language: string, context = "") {
  const svc = cloudStt();
  if (!svc) throw new SttError("No transcription service is set up.");
  if (svc.provider === "haven") return viaHaven(audio, language, context.slice(-600));
  const form = new FormData();
  form.append("file", toWav(audio), "speech.wav");
  const prompt = context.slice(-600);
  if (svc.provider === "groq") {
    form.append("model", "whisper-large-v3-turbo");
    form.append("language", language);
    form.append("temperature", "0");
    form.append("response_format", "json");
    if (prompt) form.append("prompt", prompt);
  } else {
    form.append("model", "gpt-transcribe");
    form.append("languages[]", language);
    if (prompt) form.append("prompt", prompt);
  }
  const url = svc.provider === "groq" ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions";
  // Inside the apps, requests go through Tauri so the service's browser rules (CORS) don't apply.
  const doFetch = inApp ? (await import("@tauri-apps/plugin-http")).fetch : fetch;
  const name = svc.provider === "groq" ? "Groq" : "OpenAI";
  let res: Response;
  try {
    res = await doFetch(url, { method: "POST", headers: { Authorization: `Bearer ${svc.key}` }, body: form });
  } catch (e) {
    // In a browser tab (not the apps), the service may also refuse to answer web pages directly.
    throw new SttError(inApp ? `Couldn't reach ${name}${because(e)}. Check your internet connection.` : `Couldn't reach ${name} from this browser — check your connection, or use the Haven app.`);
  }
  if (res.status === 401) throw new SttError(`${name} didn't accept the API key. Check it in Settings.`);
  if (res.status === 429) throw new SttError("The transcription service is rate limiting — some lines will be transcribed on this device.");
  if (!res.ok) throw new SttError(`The transcription service answered ${res.status}.`);
  const out = (await res.json()) as { text?: string };
  return (out.text ?? "").trim();
}
