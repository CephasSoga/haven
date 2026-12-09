import { useState } from "react";
import { create } from "zustand";
import { cn } from "@/lib/utils";
import { Button, Modal } from "./ui";

/**
 * In-app replacement for window.confirm(). Native browser popups are blocked in some embedded
 * browsers (they silently answer "no"), and they don't match the app anyway.
 *
 *   if (!(await ask({ title: "Delete this note?", danger: true }))) return;
 *   const scope = await choose({ title: "Change which days?", choices: [...] });   // a value, or null
 */

export type Choice<T extends string> = { value: T; label: string; hint?: string };

type Request = {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** With choices, the person picks one of them (the first is selected to begin with) */
  choices?: Choice<string>[];
  /** The chosen value ("ok" for a plain question), or null when cancelled */
  resolve: (answer: string | null) => void;
};

const useConfirm = create<{ request: Request | null }>(() => ({ request: null }));

function open(opts: Omit<Request, "resolve">) {
  return new Promise<string | null>((resolve) => {
    useConfirm.getState().request?.resolve(null);
    useConfirm.setState({ request: { ...opts, resolve } });
  });
}

export async function ask(opts: Omit<Request, "resolve" | "choices">): Promise<boolean> {
  return (await open(opts)) !== null;
}

/** Asks the person to pick one of a few options; null if they cancel. */
export function choose<T extends string>(opts: Omit<Request, "resolve" | "choices"> & { choices: Choice<T>[] }): Promise<T | null> {
  return open(opts) as Promise<T | null>;
}

/** Rendered once, near the root of the app. */
export function ConfirmHost() {
  const request = useConfirm((s) => s.request);
  // Keep the last request around so the dialog keeps its text while animating out.
  const [shown, setShown] = useState<Request | null>(request);
  const [picked, setPicked] = useState<string | null>(null);
  if (request && request !== shown) {
    setShown(request);
    setPicked(request.choices?.[0]?.value ?? null);
  }

  const answer = (ok: boolean) => {
    request?.resolve(ok ? (request.choices ? picked : "ok") : null);
    useConfirm.setState({ request: null });
  };

  return (
    <Modal
      open={!!request}
      onClose={() => answer(false)}
      title={shown?.title ?? ""}
      size="sm"
      top
      accent={shown?.danger ? "var(--neg)" : undefined}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={() => answer(false)}>
            {shown?.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            variant="primary"
            autoFocus
            onClick={() => answer(true)}
            className={shown?.danger ? "bg-neg text-white hover:opacity-90" : undefined}
          >
            {shown?.confirmLabel ?? "Confirm"}
          </Button>
        </>
      }
    >
      {shown?.body && <p className="text-[15px] leading-relaxed text-muted">{shown.body}</p>}
      {shown?.choices && (
        <div role="radiogroup" className={cn("flex flex-col gap-2", shown.body && "mt-4")}>
          {shown.choices.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={picked === c.value}
              onClick={() => setPicked(c.value)}
              onDoubleClick={() => (setPicked(c.value), request?.resolve(c.value), useConfirm.setState({ request: null }))}
              className={cn(
                "flex items-start gap-3 rounded-2xl border px-4 py-3 text-left transition-colors",
                picked === c.value ? "border-ink bg-sunken/60" : "border-line hover:border-line-strong",
              )}
            >
              <span className={cn("mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border", picked === c.value ? "border-ink" : "border-line-strong")}>
                {picked === c.value && <span className="size-2 rounded-full bg-ink" />}
              </span>
              <span>
                <span className="block text-[14px] font-medium">{c.label}</span>
                {c.hint && <span className="block text-[12px] text-muted">{c.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
