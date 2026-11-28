import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

/*
 * The privacy lock: modules you choose stay closed behind a PIN or a password, so someone using your device
 * can't look at your calendar, money or notes. While they're locked, their data also stays off the Today page
 * and out of what the assistant reads.
 *
 * It's a screen, not encryption (the Vault and Decisions are encrypted): it guards the app, not the files on
 * disk. Each device has its own lock. The PIN itself is never stored: only a slow hash of it (PBKDF2-SHA-256).
 */

export type LockKind = "pin" | "password";

type LockConfig = {
  kind: LockKind;
  salt: string;
  hash: string;
  iterations: number;
  /** The module ids that are locked */
  modules: string[];
  /** Lock again after this many idle minutes; 0: as soon as you leave Haven */
  autoLock: number;
};

type Stored = {
  config: LockConfig | null;
  /** Wrong tries in a row, and how long to wait before the next one */
  failures: number;
  waitUntil: number;
};

export const useLockConfig = create<Stored & { set: (p: Partial<Stored>) => void }>()(
  persist((set) => ({ config: null, failures: 0, waitUntil: 0, set }), { name: "haven:lock", version: 1 }),
);

/** Unlocked for now (never stored: every launch starts locked). */
export const useUnlocked = create<{ open: boolean; at: number }>()(() => ({ open: false, at: 0 }));

const ITER = 210_000;
const enc = new TextEncoder();
const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hashOf(secret: string, salt: string, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(salt), iterations, hash: "SHA-256" }, key, 256);
  return b64(bits);
}

/** Compares without stopping at the first difference. */
const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

/** Sets up (or replaces) the lock. The caller has already checked the old PIN, if there was one. */
export async function setLock(secret: string, kind: LockKind, modules: string[], autoLock: number) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashOf(secret, salt, ITER);
  useLockConfig.getState().set({ config: { kind, salt, hash, iterations: ITER, modules, autoLock }, failures: 0, waitUntil: 0 });
  useUnlocked.setState({ open: true, at: Date.now() });
}

/** Changes what's locked and when, keeping the PIN. */
export function updateLock(patch: Partial<Pick<LockConfig, "modules" | "autoLock">>) {
  const { config, set } = useLockConfig.getState();
  if (config) set({ config: { ...config, ...patch } });
}

export function removeLock() {
  useLockConfig.getState().set({ config: null, failures: 0, waitUntil: 0 });
  useUnlocked.setState({ open: false, at: 0 });
}

/** How long before another try is allowed (ms), after too many wrong ones. */
export const waitLeft = () => Math.max(0, useLockConfig.getState().waitUntil - Date.now());

/** Checks the PIN; right: unlocks everything. Wrong tries make you wait longer and longer after the fifth. */
export async function unlock(secret: string): Promise<"ok" | "wrong" | "wait"> {
  const { config, failures, set } = useLockConfig.getState();
  if (!config) return "ok";
  if (waitLeft() > 0) return "wait";
  const ok = same(await hashOf(secret, config.salt, config.iterations), config.hash);
  if (ok) {
    set({ failures: 0, waitUntil: 0 });
    useUnlocked.setState({ open: true, at: Date.now() });
    return "ok";
  }
  const n = failures + 1;
  set({ failures: n, waitUntil: n >= 5 ? Date.now() + Math.min(15 * 60_000, 30_000 * 2 ** (n - 5)) : 0 });
  return n >= 5 ? "wait" : "wrong";
}

/** Checks the PIN without unlocking (for changing settings). */
export async function verify(secret: string) {
  const { config } = useLockConfig.getState();
  return !config || same(await hashOf(secret, config.salt, config.iterations), config.hash);
}

export const lockNow = () => useUnlocked.setState({ open: false, at: 0 });

/** Is this module behind the lock right now? */
export function isLocked(id: string) {
  const { config } = useLockConfig.getState();
  return !!config && config.modules.includes(id) && !useUnlocked.getState().open;
}

export function useLocked(id: string) {
  const config = useLockConfig((s) => s.config);
  const open = useUnlocked((s) => s.open);
  return !!config && config.modules.includes(id) && !open;
}

/** Whether there's a lock set up at all, and whether it's open. */
export function useLockState() {
  const config = useLockConfig((s) => s.config);
  const open = useUnlocked((s) => s.open);
  return { configured: !!config, open, kind: config?.kind ?? "pin", modules: config?.modules ?? [] };
}

/** Locks again after the idle time chosen, or as soon as you leave Haven. Runs for the whole app. */
export function useAutoLock() {
  const config = useLockConfig((s) => s.config);
  const open = useUnlocked((s) => s.open);
  useEffect(() => {
    if (!config || !open) return;
    let last = Date.now();
    let hiddenAt = 0;
    const seen = () => (last = Date.now());
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        if (config.autoLock === 0) lockNow();
      } else if (hiddenAt && Date.now() - hiddenAt > config.autoLock * 60_000) lockNow();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, seen, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    const t = setInterval(() => {
      if (config.autoLock > 0 && Date.now() - last > config.autoLock * 60_000) lockNow();
    }, 10_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, seen));
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(t);
    };
  }, [config, open]);
}
