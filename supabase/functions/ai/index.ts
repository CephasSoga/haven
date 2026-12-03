// Haven AI: the app's AI requests, answered with Haven's own API key instead of the person's.
//
// POST { name, system, user, schema, effort?, maxTokens? } with the person's session token.
//   200 { text, usage }                     the answer (JSON text in the requested shape) and the month's usage after it
//   401 { error: "signed_out" }             no valid session
//   402 { error: "allowance", plan, ... }   this month's AI allowance is used up
//   413 { error: "too_long" | "too_big" }   the answer needed more room / the request is too large
//   422 { error: "declined" }               the model declined
//   502 { error: "service", message }       the AI service failed (worth trying again)
//
// Secrets (supabase secrets set …):
//   HAVEN_AI_PROVIDER     anthropic (default) | openai | groq
//   ANTHROPIC_API_KEY / OPENAI_API_KEY / GROQ_API_KEY
//   HAVEN_AI_MODEL        the model for most requests (default: claude-opus-5-5 with Anthropic)
//   HAVEN_AI_MODEL_LIGHT  optional: a model for quick jobs (sorting, short answers), e.g. claude-haiku-5-5
//   AI_PRICES             optional JSON {"model": [input $/M tokens, output $/M tokens]} for models not listed below

import Anthropic from "npm:@anthropic-ai/sdk@1.3.0";
import { caller, cors, json, LIMITS, planOf, record, resetsAt, shares, usageOf } from "../_shared/plans.ts";

type Effort = "low" | "medium" | "high";
type Body = { name: string; system: string; user: string; schema: Record<string, unknown>; effort?: Effort; maxTokens?: number };
type Answer = { text: string; model: string; inputTokens: number; outputTokens: number; cacheWrite?: number; cacheRead?: number };

class Refused extends Error {}
class TooLong extends Error {}

const PROVIDER = (Deno.env.get("HAVEN_AI_PROVIDER") ?? "anthropic") as "anthropic" | "openai" | "groq";
const DEFAULT_MODEL = { anthropic: "claude-opus-5-5", openai: "gpt-6-astra", groq: "openai/gpt-oss-120b" }[PROVIDER];
const MODEL = Deno.env.get("HAVEN_AI_MODEL") || DEFAULT_MODEL;
const LIGHT_MODEL = Deno.env.get("HAVEN_AI_MODEL_LIGHT") || MODEL;

/** Dollars per million tokens: [input, output]. Claude's from Anthropic's published prices. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  ...(() => {
    try {
      return JSON.parse(Deno.env.get("AI_PRICES") ?? "{}");
    } catch {
      return {};
    }
  })(),
};

function costMicros(a: Answer) {
  const [input, output] = PRICES[a.model] ?? PRICES[MODEL] ?? [4, 20];
  if (!PRICES[a.model]) console.warn(`No price for ${a.model}: counted at $${input}/$${output} per million tokens. Set AI_PRICES.`);
  // Prompt caching: writes cost 1.25× input, reads 0.1×.
  const tokens = a.inputTokens + (a.cacheWrite ?? 0) * 1.25 + (a.cacheRead ?? 0) * 0.1;
  return tokens * input + a.outputTokens * output; // $/M tokens × tokens = micro-dollars
}

async function viaAnthropic(b: Body, model: string, signal: AbortSignal): Promise<Answer> {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  // Haiku has no server-side fallback; the others re-run a declined request on a fallback model.
  const fallback = model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const res = await client.beta.messages
    .stream(
      {
        model,
        ...fallback,
        max_tokens: b.maxTokens!,
        output_config: { effort: b.effort ?? "medium", format: { type: "json_schema", schema: b.schema } },
        system: b.system,
        messages: [{ role: "user", content: b.user }],
      },
      { signal },
    )
    .finalMessage();
  if (res.stop_reason === "refusal") throw new Refused();
  if (res.stop_reason === "max_tokens") throw new TooLong();
  const text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const u = res.usage;
  return { text, model: res.model, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheWrite: u.cache_creation_input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0 };
}

async function post(url: string, key: string, body: unknown, signal: AbortSignal) {
  const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function viaOpenAi(b: Body, model: string, signal: AbortSignal): Promise<Answer> {
  const res = await post(
    "https://api.openai.com/v1/responses",
    Deno.env.get("OPENAI_API_KEY")!,
    {
      model,
      instructions: b.system,
      input: b.user,
      text: { format: { type: "json_schema", name: b.name, schema: b.schema, strict: true } },
      reasoning: { effort: b.effort ?? "medium" },
      max_output_tokens: b.maxTokens,
    },
    signal,
  );
  const parts = (res.output ?? []).filter((o: { type: string }) => o.type === "message").flatMap((o: { content?: unknown[] }) => o.content ?? []);
  if (parts.some((p: { type: string }) => p.type === "refusal")) throw new Refused();
  if (res.status === "incomplete" && res.incomplete_details?.reason === "max_output_tokens") throw new TooLong();
  const text = parts.map((p: { type: string; text?: string }) => (p.type === "output_text" ? (p.text ?? "") : "")).join("");
  return { text, model, inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 };
}

async function viaGroq(b: Body, model: string, signal: AbortSignal): Promise<Answer> {
  const res = await post(
    "https://api.groq.com/openai/v1/chat/completions",
    Deno.env.get("GROQ_API_KEY")!,
    {
      model,
      messages: [
        { role: "system", content: `${b.system}\n\nAnswer directly with the JSON asked for. There are no tools to call.` },
        { role: "user", content: b.user },
      ],
      response_format: { type: "json_schema", json_schema: { name: b.name, schema: b.schema, strict: true } },
      max_completion_tokens: b.maxTokens,
      ...(model.includes("gpt-oss") ? { reasoning_effort: b.effort ?? "medium" } : {}),
    },
    signal,
  );
  const choice = res.choices?.[0];
  if (choice?.message?.refusal) throw new Refused();
  if (choice?.finish_reason === "length") throw new TooLong();
  return { text: choice?.message?.content ?? "", model, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const user = await caller(req);
  if (!user) return json({ error: "signed_out" }, 401);

  let b: Body;
  try {
    b = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (typeof b.system !== "string" || typeof b.user !== "string" || typeof b.schema !== "object" || !b.schema || typeof b.name !== "string") return json({ error: "bad_request" }, 400);
  // About 300,000 tokens: far beyond any request the app makes, short of the models' limits.
  if (b.system.length + b.user.length > 1_000_000) return json({ error: "too_big" }, 413);
  b.name = b.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "answer";
  b.effort = (["low", "medium", "high"] as const).includes(b.effort as Effort) ? b.effort : "medium";
  b.maxTokens = Math.max(256, Math.min(Number(b.maxTokens) || 16000, 32000));

  const [{ plan }, used] = await Promise.all([planOf(user.id), usageOf(user.id)]);
  if (shares(plan, used).ai >= 1) return json({ error: "allowance", plan, resetsAt: resetsAt() }, 402);

  // Quick jobs can go to a lighter model, when one is set.
  const model = b.effort === "low" ? LIGHT_MODEL : MODEL;
  let answer: Answer;
  try {
    answer = await (PROVIDER === "anthropic" ? viaAnthropic : PROVIDER === "openai" ? viaOpenAi : viaGroq)(b, model, req.signal);
  } catch (e) {
    if (e instanceof Refused) return json({ error: "declined" }, 422);
    if (e instanceof TooLong) return json({ error: "too_long" }, 413);
    if (req.signal.aborted) return json({ error: "stopped" }, 499);
    console.error("ai", e);
    return json({ error: "service", message: e instanceof Error ? e.message.slice(0, 300) : String(e) }, 502);
  }

  const cost = costMicros(answer);
  await record(user.id, cost);
  const after = shares(plan, { costMicros: used.costMicros + cost, audioSeconds: used.audioSeconds });
  return json({ text: answer.text, usage: { plan, ai: after.ai, audio: after.audio, resetsAt: resetsAt(), limits: LIMITS[plan] } });
});
