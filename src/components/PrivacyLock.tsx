import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Lock, LockOpen, ShieldCheck } from "lucide-react";
import { Button, Card, Field, Input, Modal, Segmented, Select } from "@/components/ui";
import { cn } from "@/lib/utils";
import { MODULES } from "@/modules/registry";
import { lockNow, removeLock, setLock, updateLock, useLockConfig, useLockState, verify, type LockKind } from "@/lib/lock";
import { LockScreen } from "./LockScreen";

const AUTO = [
  { value: 0, label: "As soon as I leave Haven" },
  { value: 1, label: "After 1 minute idle" },
  { value: 5, label: "After 5 minutes idle" },
  { value: 15, label: "After 15 minutes idle" },
  { value: 60, label: "After an hour idle" },
];

const valid = (kind: LockKind, s: string) => (kind === "pin" ? /^\d{4,8}$/.test(s) : s.length >= 6);

/** Settings → Privacy lock. */
export function PrivacyLockSection() {
  const { configured, open, modules } = useLockState();
  const autoLock = useLockConfig((s) => s.config?.autoLock ?? 5);
  const [setup, setSetup] = useState<"new" | "change" | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  // From "Set up the privacy lock on this device": open the setup with the modules your other device locks.
  const [params, setParams] = useSearchParams();
  const [suggested, setSuggested] = useState<string[] | undefined>();
  useEffect(() => {
    const wanted = params.get("lock");
    if (wanted === null) return;
    if (!configured) {
      setSuggested(wanted.split(",").filter((id) => MODULES.some((m) => m.id === id)));
      setSetup("new");
    }
    setParams((p) => (p.delete("lock"), p), { replace: true });
  }, [params, configured, setParams]);
  const [turningOff, setTurningOff] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">Privacy lock</h2>
      <Card>
        {!configured ? (
          <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-medium">Lock modules with a PIN or password</div>
              <div className="mt-0.5 max-w-lg text-[13px] text-muted">So someone using this device can't look at your money, calendar or notes. While they're locked, they're also kept off the Today page and out of what the assistant reads.</div>
            </div>
            <Button onClick={() => setSetup("new")}>
              <ShieldCheck className="size-4" /> Set up
            </Button>
          </div>
        ) : !open ? (
          <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 font-medium">
                <Lock className="size-4" /> On, and locked
              </div>
              <div className="mt-0.5 text-[13px] text-muted">
                {modules.length} module{modules.length === 1 ? "" : "s"} locked. Unlock to change the lock.
              </div>
            </div>
            <Button onClick={() => setUnlocking(true)}>Unlock</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-5 px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-medium">
                <LockOpen className="size-4" /> On, and open for now
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={lockNow}>
                  <Lock className="size-3.5" /> Lock now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSetup("change")}>
                  Change PIN or password
                </Button>
                <Button size="sm" variant="danger" onClick={() => setTurningOff(true)}>
                  Turn off
                </Button>
              </div>
            </div>
            <ModulePicker value={modules} onChange={(m) => updateLock({ modules: m })} />
            <Field label="Lock again">
              {(id) => (
                <Select id={id} value={autoLock} onChange={(e) => updateLock({ autoLock: Number(e.target.value) })} className="sm:w-72">
                  {AUTO.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <p className="text-[12px] text-faint">This guards the app, not the files on this device (the Vault and Decisions are encrypted). Each device has its own lock.</p>
          </div>
        )}
      </Card>

      <SetupDialog mode={setup} suggested={suggested} onClose={() => setSetup(null)} />
      <Modal open={unlocking} onClose={() => setUnlocking(false)} title="Unlock" size="sm">
        <LockScreen what="Haven" compact onOpen={() => setUnlocking(false)} />
      </Modal>
      <TurnOff open={turningOff} onClose={() => setTurningOff(false)} />
    </section>
  );
}

function ModulePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium text-muted">Locked modules</span>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {MODULES.map((m) => {
          const on = value.includes(m.id);
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(m.id)}
              aria-pressed={on}
              className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] font-medium transition-colors", on ? "border-ink bg-ink text-canvas" : "border-line hover:border-line-strong")}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{m.name}</span>
              {on && <Lock className="ml-auto size-3.5 shrink-0" />}
            </button>
          );
        })}
      </div>
      {value.some((id) => ["calendar", "finances", "notes", "projects"].includes(id)) && !value.includes("assistant") && (
        <p className="text-[12px] text-muted">While they're locked, the assistant can't see them. Lock the Assistant too to keep your past chats private.</p>
      )}
    </div>
  );
}

/** Setting up the lock, or changing its PIN (the current one first). */
function SetupDialog({ mode, suggested, onClose }: { mode: "new" | "change" | null; suggested?: string[]; onClose: () => void }) {
  const current = useLockConfig((s) => s.config);
  const [kind, setKind] = useState<LockKind>("pin");
  const [secret, setSecret] = useState("");
  const [again, setAgain] = useState("");
  const [old, setOld] = useState("");
  const [modules, setModules] = useState<string[]>(["finances", "subscriptions"]);
  // The modules your other device locks, when it's set up from that suggestion.
  useEffect(() => {
    if (mode === "new" && suggested?.length) setModules(suggested);
  }, [mode, suggested]);
  const [autoLock, setAutoLock] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => {
    setSecret("");
    setAgain("");
    setOld("");
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  const save = async () => {
    if (!valid(kind, secret)) return setError(kind === "pin" ? "A PIN is 4 to 8 digits." : "Use at least 6 characters.");
    if (secret !== again) return setError("They don't match.");
    setBusy(true);
    if (mode === "change" && !(await verify(old))) {
      setBusy(false);
      return setError(`The current ${current?.kind === "password" ? "password" : "PIN"} isn't right.`);
    }
    await setLock(secret, kind, mode === "change" ? (current?.modules ?? modules) : modules, mode === "change" ? (current?.autoLock ?? autoLock) : autoLock);
    setBusy(false);
    close();
  };
  const input = (value: string, set: (v: string) => void, placeholder: string, autoFocus = false) => (
    <Input
      type="password"
      inputMode={kind === "pin" ? "numeric" : undefined}
      autoComplete="new-password"
      value={value}
      onChange={(e) => set(kind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 8) : e.target.value)}
      placeholder={placeholder}
      autoFocus={autoFocus}
    />
  );
  return (
    <Modal
      open={!!mode}
      onClose={close}
      title={mode === "change" ? "Change PIN or password" : "Set up the privacy lock"}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !secret || !again || (mode === "change" && !old)}>
            {mode === "change" ? "Change" : "Turn on"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {mode === "change" && (
          <Field label={`Current ${current?.kind === "password" ? "password" : "PIN"}`}>
            {() => <Input type="password" value={old} onChange={(e) => setOld(e.target.value)} autoFocus autoComplete="current-password" />}
          </Field>
        )}
        <Segmented<LockKind>
          layoutId="lock-kind"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setSecret("");
            setAgain("");
          }}
          options={[
            { value: "pin", label: "PIN (4–8 digits)" },
            { value: "password", label: "Password" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {input(secret, setSecret, kind === "pin" ? "New PIN" : "New password", mode === "new")}
          {input(again, setAgain, "Once more")}
        </div>
        {mode === "new" && (
          <>
            <ModulePicker value={modules} onChange={setModules} />
            <Field label="Lock again">
              {(id) => (
                <Select id={id} value={autoLock} onChange={(e) => setAutoLock(Number(e.target.value))}>
                  {AUTO.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        )}
        {error && <p className="text-[13px] text-neg">{error}</p>}
        <p className="text-[12px] text-faint">If you forget it, your Haven account password removes it. Haven never stores the {kind === "pin" ? "PIN" : "password"} itself.</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function TurnOff({ open, onClose }: { open: boolean; onClose: () => void }) {
  const kind = useLockConfig((s) => s.config?.kind ?? "pin");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Turn off the privacy lock?" size="sm">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await verify(secret)) {
            removeLock();
            setSecret("");
            onClose();
          } else setError(true);
        }}
      >
        <p className="text-[13px] text-muted">Every module opens freely on this device again.</p>
        <Input type="password" value={secret} onChange={(e) => (setSecret(e.target.value), setError(false))} placeholder={`Your ${kind === "password" ? "password" : "PIN"}`} autoFocus />
        {error && <p className="text-[13px] text-neg">That's not it.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" disabled={!secret}>
            Turn off
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Wraps a part of Settings that would show locked data (backups contain everything). */
export function LockedSection({ children, what }: { children: React.ReactNode; what: string }) {
  const { configured, open } = useLockState();
  const [unlocking, setUnlocking] = useState(false);
  if (!configured || open) return <>{children}</>;
  return (
    <>
      <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 font-medium">
            <Lock className="size-4" /> {what}
          </div>
          <div className="mt-0.5 text-[13px] text-muted">Behind the privacy lock: a backup holds everything.</div>
        </div>
        <Button onClick={() => setUnlocking(true)}>Unlock</Button>
      </div>
      <Modal open={unlocking} onClose={() => setUnlocking(false)} title="Unlock" size="sm">
        <LockScreen what="Haven" compact onOpen={() => setUnlocking(false)} />
      </Modal>
    </>
  );
}
