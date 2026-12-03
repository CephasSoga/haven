/**
 * Where to download Haven's apps. Each release carries the installers under names that never change
 * (Haven-Setup.exe, Haven.apk), so these links always give the latest version. VITE_DOWNLOAD_BASE can point
 * them somewhere else later (your own website or a CDN), with the same file names.
 */

const REPO = "https://github.com/CephasSoga/haven";
const BASE = ((import.meta.env.VITE_DOWNLOAD_BASE as string | undefined) || `${REPO}/releases/latest/download`).replace(/\/$/, "");

export const DOWNLOADS = {
  windows: `${BASE}/Haven-Setup.exe`,
  android: `${BASE}/Haven.apk`,
  /** Every version, with notes */
  releases: `${REPO}/releases`,
};

/** The visitor's system, to put the right download first. */
export function visitorPlatform(): "windows" | "android" | "other" {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/Windows/i.test(ua)) return "windows";
  return "other";
}
