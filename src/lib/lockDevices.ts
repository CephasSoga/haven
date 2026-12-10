import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useLockConfig } from "@/lib/lock";
import { inApp, onAndroid } from "@/lib/platform";

/*
 * Which of your devices have a privacy lock, and which modules each one locks. It travels with your account so a
 * device without a lock can suggest setting one up. The lock itself (the PIN, its hash) never leaves the device:
 * each device has its own.
 */

export type LockedDevice = { label: string; modules: string[]; at: number };

export const useLockDevices = create<{ devices: Record<string, LockedDevice> }>()(
  persist(() => ({ devices: {} }), { name: "haven:locks", version: 1 }),
);

/** This device's id, the same one sync uses. */
const deviceId = () => {
  try {
    return localStorage.getItem("haven:device");
  } catch {
    return null;
  }
};

const label = () => (inApp ? (onAndroid ? "Android app" : "Windows app") : "web browser");

/** The locks on your other devices (newest first). */
export function otherLocks(devices: Record<string, LockedDevice>) {
  const me = deviceId();
  return Object.entries(devices)
    .filter(([id, d]) => id !== me && d.modules.length > 0)
    .map(([, d]) => d)
    .sort((a, b) => b.at - a.at);
}

/**
 * Keeps this device's line up to date: written once the device has synced (so it doesn't overwrite the others'
 * lines with an old copy), and written again if a copy from another device arrives without it.
 */
export function useLockDevicesNote(synced: boolean) {
  const config = useLockConfig((s) => s.config);
  const devices = useLockDevices((s) => s.devices);
  useEffect(() => {
    const me = deviceId();
    if (!synced || !me) return;
    const mine = devices[me];
    const modules = config?.modules ?? [];
    if (!modules.length) {
      if (mine) {
        const rest = { ...devices };
        delete rest[me];
        useLockDevices.setState({ devices: rest });
      }
      return;
    }
    if (mine && mine.label === label() && mine.modules.join() === modules.join()) return;
    useLockDevices.setState({ devices: { ...devices, [me]: { label: label(), modules, at: Date.now() } } });
  }, [synced, config, devices]);
}
