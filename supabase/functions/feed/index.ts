// Haven's feed fetcher for the web app: browsers won't let a page read most news and podcast feeds directly, so the
// page asks this function instead. (The installed apps fetch feeds natively; the dev server has its own copy.)
//
// GET ?url=… with a signed-in person's session → the feed (XML) or catalogue (JSON).
// Guard rails: signed-in people only, public http(s) addresses only (checked again at every redirect), feed-like or
// JSON answers only, up to 30 MB.

import { caller, cors } from "../_shared/plans.ts";

const PRIVATE_HOST = /^(localhost|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:|metadata\.)/i;
const MAX_BYTES = 30 * 1024 * 1024;

const fail = (status: number, message: string) => new Response(message, { status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
const isPublic = (u: URL) => /^https?:$/.test(u.protocol) && !PRIVATE_HOST.test(u.hostname) && !/^\d+$/.test(u.hostname);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return fail(405, "Only GET is allowed.");
  if (!(await caller(req))) return fail(401, "Sign in to read feeds.");

  let target: URL;
  try {
    target = new URL(new URL(req.url).searchParams.get("url") ?? "");
  } catch {
    return fail(400, "That isn't a valid address.");
  }

  try {
    let upstream: Response | null = null;
    // Redirects are followed by hand, so each hop is checked.
    for (let hop = 0; hop < 5; hop++) {
      if (!isPublic(target)) return fail(400, "Only public web addresses can be fetched.");
      upstream = await fetch(target, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; Haven feed reader)",
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, application/json;q=0.9, */*;q=0.5",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const next = upstream.status >= 300 && upstream.status < 400 ? upstream.headers.get("location") : null;
      if (!next) break;
      target = new URL(next, target);
      upstream = null;
    }
    if (!upstream) return fail(508, "Too many redirects.");
    if (!upstream.ok) return fail(502, `The source answered ${upstream.status}.`);
    if (Number(upstream.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "That feed is too large.");
    const type = upstream.headers.get("content-type") ?? "";
    const text = await upstream.text();
    if (text.length > MAX_BYTES) return fail(413, "That feed is too large.");
    const looksLikeFeed = /xml|rss|atom/i.test(type) || /^\s*(<\?xml|<rss|<feed|<urlset|<sitemapindex)/i.test(text);
    const json = /json/i.test(type) && /^\s*[[{]/.test(text);
    if (!looksLikeFeed && !json) return fail(415, "That address isn't a news feed.");
    return new Response(text, {
      headers: { ...cors, "Content-Type": json ? "application/json; charset=utf-8" : "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return fail(504, e instanceof Error && e.name === "TimeoutError" ? "The source took too long to answer." : "The source couldn't be reached.");
  }
});
