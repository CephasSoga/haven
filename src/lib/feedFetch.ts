import { useAuth } from "@/lib/cloud";
import { callFunction } from "@/lib/plan";

/**
 * In a browser, reads a feed (or a catalogue) that won't let web pages read it directly. While developing, the
 * dev server's own fetcher does it (/api/feed); on a hosted web app, Haven's server function "feed", for signed-in
 * people. Without either, it answers 404, which each module explains in its own words.
 * (The installed apps don't need this: they fetch natively.)
 */
export async function viaFetcher(url: string): Promise<Response> {
  const q = `url=${encodeURIComponent(url)}`;
  if (import.meta.env.DEV) return fetch(`/api/feed?${q}`, { headers: { "X-Haven": "1" } });
  if (useAuth.getState().status !== "signed-in") return new Response("Sign in to read feeds on the web.", { status: 404 });
  return callFunction(`feed?${q}`, { method: "GET" }).catch(() => new Response("Couldn't reach Haven's server.", { status: 502 }));
}
