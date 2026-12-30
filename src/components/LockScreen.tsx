import { useEffect, useRef, useState, type ReactNode } from "react";
import { Delete, Lock, Loader2 } from "lucide-react";
import { Button, Card, Input, Modal } from "@/components/ui";
import { cn } from "@/lib/utils";
import { cloudEnabled, signIn, useAuth } from "@/lib/cloud";
import { removeLock, unlock, useLockState, waitLeft } from "@/lib/lock";

/** In place of a locked module: the PIN pad (or a password field). */
export function LockScreen({ what, compact, onOpen }: { what: string; compact?: boolean; onOpen?: () => void }) {
  const { kind } = useLockState();
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "wrong" | "wait">("idle");
  const [wait, setWait] = useState(waitLeft());
  const [forgot, setForgot] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  // After too many wrong tries: count the wait down.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait(waitLeft()), 500);
    return () => clearInterval(t);
  }, [wait]);

  const attempt = async (secret: string) => {
    if (!secret || state === "checking") return;
    setState("checking");
    const r = await unlock(secret);
    setValue("");
    if (r === "ok") return onOpen?.();
    setState(r);
    setWait(waitLeft());
    field.current?.focus();
  };

  // Digits typed or tapped; OK (or Enter) checks them.
  const press = (d: string) => {
    if (wait > 0 || state === "checking") return;
    const next = (value + d).slice(0, 8);
    setValue(next);
    setState("idle");
  };

  useEffect(() => {
    if (kind !== "pin") return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setValue((v) => v.slice(0, -1));
      else if (e.key === "Enter") void attempt(value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const waiting = wait > 0;
  return (
    <div className={cn("flex items-center justify-center", !compact && "min-h-[60dvh]")}>
      <Card className={cn("flex w-full max-w-sm flex-col items-center gap-5 text-center", compact ? "border-0 p-2 shadow-none" : "p-8")}>
        <span className="flex size-12 items-center justify-center rounded-2xl bg-sunken text-muted">
          <Lock className="size-5" />
        </span>
        <div>
          <h2 className="font-serif text-2xl">{what} is locked</h2>
          <p className="mt-1 text-[13px] text-muted">{kind === "pin" ? "Enter your PIN to open it." : "Enter your password to open it."}</p>
        </div>

        {kind === "pin" ? (
          <>
            <div className="flex h-4 items-center gap-2.5" aria-label={`${value.length} digits entered`}>
              {Array.from({ length: Math.max(4, value.length) }, (_, i) => (
                <span key={i} className={cn("size-3 rounded-full transition-colors", i < value.length ? "bg-ink" : "bg-line-strong", state === "wrong" && "bg-neg")} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <Key key={d} onClick={() => press(d)} disabled={waiting}>
                  {d}
                </Key>
              ))}
              <Key onClick={() => setValue((v) => v.slice(0, -1))} disabled={waiting || !value} label="Delete">
                <Delete className="size-5" />
              </Key>
              <Key onClick={() => press("0")} disabled={waiting}>
                0
              </Key>
              <Key onClick={() => void attempt(value)} disabled={waiting || value.length < 4} label="Unlock" primary>
                {state === "checking" ? <Loader2 className="size-5 animate-spin" /> : "OK"}
              </Key>
            </div>
          </>
        ) : (
          <form
            className="flex w-full flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void attempt(value);
            }}
          >
            <Input ref={field} type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Password" disabled={waiting} autoComplete="current-password" />
            <Button type="submit" variant="primary" disabled={!value || waiting || state === "checking"}>
              {state === "checking" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} Unlock
            </Button>
          </form>
        )}

        <p className={cn("min-h-5 text-[13px]", state === "wrong" || waiting ? "text-neg" : "text-muted")}>
          {waiting ? `Too many tries. Wait ${Math.ceil(wait / 1000)} s.` : state === "wrong" ? `That's not it.` : ""}
        </p>
        <button onClick={() => setForgot(true)} className="text-[12px] text-faint hover:text-muted">
          Forgot it?
        </button>
      </Card>
      <Forgot open={forgot} onClose={() => setForgot(false)} />
    </div>
  );
}

function Key({ children, onClick, disabled, label, primary }: { children: ReactNode; onClick: () => void; disabled?: boolean; label?: string; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "flex size-16 items-center justify-center rounded-full text-[22px] font-medium tabular transition-colors disabled:opacity-30",
        primary ? "bg-primary text-[15px] text-on-primary" : "bg-sunken hover:bg-line",
      )}
    >
      {children}
    </button>
  );
}

/** Removing a forgotten lock: by proving it's you with your Haven account password. */
function Forgot({ open, onClose }: { open: boolean; onClose: () => void }) {
  const account = useAuth((s) => s.account);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const can = cloudEnabled && !!account?.email;
  return (
    <Modal open={open} onClose={onClose} title="Forgot your PIN?" size="sm">
      {can ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await signIn(account!.email, password);
              removeLock();
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : "That didn't work.");
            } finally {
              setBusy(false);
              setPassword("");
            }
          }}
        >
          <p className="text-[13px] text-muted">Enter the password of your Haven account ({account!.email}) to remove the lock. You can set a new one in Settings.</p>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Account password" autoFocus autoComplete="current-password" />
          {error && <p className="text-[13px] text-neg">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={!password || busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Remove the lock
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3 text-[13px] text-muted">
          <p>Without a Haven account on this device, the lock can't be removed from here.</p>
          <div className="flex justify-end">
            <Button onClick={onClose}>OK</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Wraps a module page: the lock screen while it's locked. */
export function LockGuard({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const { configured, open, modules } = useLockState();
  if (configured && !open && modules.includes(id)) return <LockScreen what={name} />;
  return <>{children}</>;
}

/** On the Today page and in the year recap: some of it is hidden behind the lock. */
export function LockedHint({ children = "Some of your day is behind the privacy lock." }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card className="flex items-center gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-muted">
          <Lock className="size-4" />
        </span>
        <span className="flex-1 text-[13px] text-muted">{children}</span>
        <Button size="sm" onClick={() => setOpen(true)}>
          Unlock
        </Button>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Unlock" size="sm">
        <LockScreen what="Haven" compact onOpen={() => setOpen(false)} />
      </Modal>
    </>
  );
}
