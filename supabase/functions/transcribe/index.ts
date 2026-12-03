// Haven transcription: one utterance of a meeting (a 16 kHz mono WAV), transcribed with Haven's own key.
//
// POST multipart form: file (audio/wav), language (two letters), prompt (optional: the conversation just before).
//   200 { text, usage }   401 signed out   402 { error: "allowance" } this month's minutes are used up   502 service failed
//
// Secrets: HAVEN_STT_PROVIDER groq | openai (default: groq when GROQ_API_KEY is set), GROQ_API_KEY / OPENAI_API_KEY.

import { caller, cors, json, LIMITS, planOf, record, resetsAt, shares, usageOf } from "../_shared/plans.ts";

const PROVIDER = (Deno.env.get("HAVEN_STT_PROVIDER") ?? (Deno.env.get("GROQ_API_KEY") ? "groq" : "openai")) as "groq" | "openai";
/** About two minutes of 16 kHz 16-bit mono audio: utterances are much shorter. */
const MAX_BYTES = 4_000_000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size > MAX_BYTES) return json({ error: "bad_request" }, 400);
  const language = String(form.get("language") ?? "en").slice(0, 2);
  const prompt = String(form.get("prompt") ?? "").slice(-600);
  // WAV: a 44-byte header, then 2 bytes per sample at 16,000 samples a second.
  const seconds = Math.max(1, (file.size - 44) / 32_000);

  const [{ plan }, used] = await Promise.all([planOf(user.id), usageOf(user.id)]);
  if (shares(plan, used).audio >= 1) return json({ error: "allowance", plan, resetsAt: resetsAt() }, 402);

  const out = new FormData();
  out.append("file", file, "speech.wav");
  if (PROVIDER === "groq") {
    out.append("model", "whisper-large-v3-turbo");
    out.append("language", language);
    out.append("temperature", "0");
    out.append("response_format", "json");
  } else {
    out.append("model", "gpt-transcribe");
    out.append("languages[]", language);
  }
  if (prompt) out.append("prompt", prompt);
  const url = PROVIDER === "groq" ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions";
  const key = Deno.env.get(PROVIDER === "groq" ? "GROQ_API_KEY" : "OPENAI_API_KEY");
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: out, signal: req.signal });
  } catch (e) {
    console.error("transcribe", e);
    return json({ error: "service" }, 502);
  }
  if (!res.ok) {
    console.error("transcribe", res.status, (await res.text()).slice(0, 300));
    return json({ error: res.status === 429 ? "busy" : "service" }, res.status === 429 ? 429 : 502);
  }
  const { text } = (await res.json()) as { text?: string };

  await record(user.id, 0, seconds);
  const after = shares(plan, { costMicros: used.costMicros, audioSeconds: used.audioSeconds + seconds });
  return json({ text: (text ?? "").trim(), usage: { plan, ai: after.ai, audio: after.audio, resetsAt: resetsAt(), limits: LIMITS[plan] } });
});
