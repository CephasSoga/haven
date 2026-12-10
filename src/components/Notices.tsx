import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CloudOff, Info, X } from "lucide-react";
import { dismissNotice, showNotice, useNotices, type Notice } from "@/lib/notices";
import { syncNow, useSync } from "@/lib/sync";
import { useAuth } from "@/lib/cloud";
import { useLockConfig } from "@/lib/lock";
import { otherLocks, useLockDevices, useLockDevicesNote } from "@/lib/lockDevices";
import { MODULES } from "@/modules/registry";
import { cn } from "@/lib/utils";

const TONES: Record<Notice["tone"], { icon: typeof Info; tint: string }> = {
  error: { icon: AlertTriangle, tint: "bg-neg/10 text-neg" },
  warning: { icon: CloudOff, tint: "bg-note-soft text-note" },
  info: { icon: Info, tint: "bg-cal-soft text-cal" },
};

/** Tells you when syncing stops working — and quietly takes the notice away once it recovers. */
function useSyncNotices() {
  useEffect(
    () =>
      useSync.subscribe((s, prev) => {
        if (s.phase === prev.phase) return;
        // A device that has never synced gets its own warning (below) instead.
        if (s.phase === "error" && s.deviceSynced !== false)
          showNotice({
            id: "sync",
            tone: "warning",
            title: "Sync isn't working right now",
            body: `Your changes are safe on this device and will be sent when it works again.${s.message ? ` (${s.message})` : ""}`,
            action: { label: "Try again", run: () => void syncNow() },
            sticky: true,
          });
        if (s.phase === "idle" && prev.phase === "error") dismissNotice("sync");
      }),
    [],
  );
}

/** Lock suggestions you've already seen (or set aside) on this device, so they don't come back. */
const SEEN = "haven:lock-hint-seen";
const seenHint = (key: string) => {
  try {
    return localStorage.getItem(SEEN) === key;
  } catch {
    return false;
  }
};
const setAsideHint = (key: string) => {
  try {
    localStorage.setItem(SEEN, key);
  } catch {
    /* only a convenience */
  }
};
const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * On a device that's new to your account: first, that it hasn't synced yet (your data from your other devices isn't
 * here); then, once it has, that your other devices lock some modules with a PIN and this one doesn't (each device
 * has its own lock).
 */
function useNewDeviceNotice() {
  const signedIn = useAuth((s) => s.status === "signed-in");
  const deviceSynced = useSync((s) => s.deviceSynced);
  const phase = useSync((s) => s.phase);
  const message = useSync((s) => s.message);
  const hasLock = useLockConfig((s) => !!s.config);
  const devices = useLockDevices((s) => s.devices);
  useLockDevicesNote(signedIn && deviceSynced === true);

  useEffect(() => {
    if (!signedIn || deviceSynced === null) return dismissNotice("new-device");
    if (deviceSynced === false) {
      // The first sync usually takes a few seconds (and may ask which data to keep): warn only if it doesn't finish.
      if (phase === "syncing") return;
      showNotice({
        id: "new-device",
        tone: "warning",
        sticky: true,
        title: "This device isn't synced yet",
        body: `Your data from your other devices isn't here yet, and what you do here stays on this device until it syncs.${phase === "offline" ? " You're offline." : message ? ` (${message})` : ""}`,
        action: { label: "Sync now", run: () => void syncNow() },
      });
      return;
    }
    const others = hasLock ? [] : otherLocks(devices);
    const key = others.map((o) => `${o.label}:${o.modules.join("+")}`).join("|");
    if (!others.length || seenHint(key)) return dismissNotice("new-device");
    const latest = others[0];
    const names = latest.modules.map((id) => MODULES.find((m) => m.id === id)?.name ?? id);
    showNotice({
      id: "new-device",
      tone: "info",
      sticky: true,
      title: "Set up the privacy lock on this device",
      body: `On your ${latest.label}, ${listOf(names)} ${names.length === 1 ? "is" : "are"} locked with a PIN. Each device has its own lock, so they're open here.`,
      action: {
        label: "Set it up",
        run: () => {
          setAsideHint(key);
          location.hash = `#/settings?lock=${encodeURIComponent(latest.modules.join(","))}`;
        },
      },
      onDismiss: () => setAsideHint(key),
    });
  }, [signedIn, deviceSynced, phase, message, hasLock, devices]);
}

export function Notices() {
  useSyncNotices();
  useNewDeviceNotice();
  const notices = useNotices((s) => s.notices);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] mx-auto flex max-w-md flex-col gap-2 md:inset-x-auto md:right-6 md:top-6 md:w-[380px]"
    >
      <AnimatePresence initial={false}>
        {notices.map((n) => {
          const { icon: Icon, tint } = TONES[n.tone];
          return (
            <motion.div
              key={n.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
              role={n.tone === "error" ? "alert" : "status"}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-line bg-raised p-3 pl-3.5 shadow-float"
            >
              <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", tint)}>
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="text-[14px] font-medium leading-snug">{n.title}</div>
                {n.body && <div className="mt-0.5 break-words text-[12.5px] leading-relaxed text-muted">{n.body}</div>}
                {n.action && (
                  <button
                    onClick={() => {
                      n.action!.run();
                      dismissNotice(n.id);
                    }}
                    className="mt-1.5 text-[13px] font-medium text-cal hover:underline"
                  >
                    {n.action.label}
                  </button>
                )}
              </div>
              <button onClick={() => (n.onDismiss?.(), dismissNotice(n.id))} aria-label="Dismiss" className="rounded-lg p-1.5 text-faint hover:bg-sunken hover:text-ink">
                <X className="size-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
