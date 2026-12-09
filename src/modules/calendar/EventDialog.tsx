import { useEffect, useRef, useState } from "react";
import { addDays, addMonths, format } from "date-fns";
import { Repeat as RepeatIcon, Trash2 } from "lucide-react";
import { Button, ColorPicker, Field, Input, Modal, Select, Switch, Textarea } from "@/components/ui";
import { dayKey, parseDay } from "@/lib/dates";
import { cn, swatch } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { choose } from "@/components/confirm";
import { fromMinutes, isRepeating, REPEAT_LABELS, repeatSummary, toMinutes, useCalendar, weeklyDays, type EventDraft, type Repeat, type Scope } from "./store";
import { DateField, TimeField } from "@/components/pickers";

/** For a day of a repeating event: change (or move, or delete) only that day, that day and the ones after, or all of them. */
export function askScope(action: "change" | "move" | "delete") {
  const verb = { change: "Change", move: "Move", delete: "Delete" }[action];
  return choose<Scope>({
    title: `${verb} which days?`,
    body: "This event repeats.",
    confirmLabel: verb,
    danger: action === "delete",
    choices: [
      { value: "this", label: "Only this day", hint: "The others stay as they are" },
      { value: "following", label: "This day and the ones after", hint: "Earlier days stay as they are" },
      { value: "all", label: "Every day", hint: "The whole series" },
    ],
  });
}

export function EventDialog({ draft, onClose }: { draft: EventDraft | null; onClose: () => void }) {
  const save = useCalendar((s) => s.save);
  const remove = useCalendar((s) => s.remove);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const [form, setForm] = useState<EventDraft | null>(draft);
  const [prevDraft, setPrevDraft] = useState(draft);
  const titleRef = useRef<HTMLInputElement>(null);

  if (draft !== prevDraft) {
    setPrevDraft(draft);
    if (draft) setForm(draft);
  }

  useEffect(() => {
    if (draft && !draft.id) requestAnimationFrame(() => titleRef.current?.focus());
  }, [draft]);

  // `form` outlives `draft` so the dialog keeps its content during the exit animation.
  const f = form ?? draft;
  if (!f) return null;

  const patch = (p: Partial<EventDraft>) => setForm({ ...f, ...p });
  const allDay = !f.start;
  const repeating = !!f.repeat && f.repeat !== "none";
  const endsBeforeStart = repeating && !!f.until && f.until < f.date;
  const invalid = !f.title.trim() || (!!f.start && !!f.end && f.end <= f.start) || endsBeforeStart;
  // Monday-first or Sunday-first, as in Settings.
  const week = Array.from({ length: 7 }, (_, i) => (i + weekStartsOn) % 7);
  const chosen = weeklyDays(f);

  // Opened on one day of a repeating event: what's saved or deleted depends on which days you pick.
  const series = f.id && f.occurrence ? useCalendar.getState().events.find((e) => e.id === f.id) : undefined;
  const inSeries = !!series && isRepeating(series);

  const submit = async () => {
    if (invalid) return;
    // Nothing changed: nothing to ask.
    if (inSeries && JSON.stringify(f) === JSON.stringify(draft)) return onClose();
    const scope: Scope | null = inSeries ? await askScope("change") : "all";
    if (!scope) return;
    save(
      {
        ...f,
        // The whole series keeps its first day, unless you picked another one.
        date: inSeries && scope === "all" && f.date === f.occurrence ? series!.date : f.date,
        title: f.title.trim(),
        location: f.location?.trim() || undefined,
        notes: f.notes?.trim() || undefined,
        // Weekdays only mean something for weekly events, and an end date only for repeating ones.
        days: f.repeat === "weekly" ? chosen : undefined,
        until: repeating ? f.until : undefined,
      },
      scope,
    );
    onClose();
  };

  const del = async () => {
    const scope: Scope | null = inSeries ? await askScope("delete") : "all";
    if (!scope) return;
    remove(f.id!, f.occurrence, scope);
    onClose();
  };

  return (
    <Modal
      open={!!draft}
      onClose={onClose}
      title={f.id ? "Edit event" : "New event"}
      accent={swatch(f.color).fg}
      footer={
        <>
          {f.id && (
            <Button variant="danger" onClick={() => void del()}>
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={invalid}>
            {f.id ? "Save changes" : "Add event"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          ref={titleRef}
          value={f.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder="What's happening?"
          className="w-full border-b border-line bg-transparent pb-2 text-xl font-medium tracking-tight placeholder:text-faint focus:border-cal focus:outline-none"
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label={inSeries ? "This day" : repeating ? "Starts on" : "Date"} className="col-span-2 sm:col-span-1">
            {(id) => <DateField id={id} value={f.date} onChange={(v) => v && patch({ date: v })} />}
          </Field>
          <div className="col-span-2 flex items-end pb-2.5 sm:col-span-1">
            <Switch
              label="All day"
              checked={allDay}
              onChange={(v) =>
                v ? patch({ start: undefined, end: undefined }) : patch({ start: "09:00", end: "10:00" })
              }
            />
          </div>
          {!allDay && (
            <>
              <Field label="Starts">
                {(id) => (
                  <TimeField
                    id={id}
                    value={f.start ?? ""}
                    onChange={(start) => {
                      if (!start) return;
                      // Keep the duration when the start moves.
                      const dur = f.start && f.end ? toMinutes(f.end) - toMinutes(f.start) : 60;
                      patch({ start, end: fromMinutes(toMinutes(start) + Math.max(dur, 15)) });
                    }}
                  />
                )}
              </Field>
              <Field label="Ends">
                {(id) => (
                  <TimeField id={id} value={f.end ?? ""} onChange={(v) => patch({ end: v || undefined })} invalid={!!f.start && !!f.end && f.end <= f.start} />
                )}
              </Field>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Field label="Repeat">
            {(id) => (
              <Select id={id} value={f.repeat ?? "none"} onChange={(e) => patch({ repeat: e.target.value as Repeat })}>
                {Object.entries(REPEAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k === "weekly" ? "Every week, on certain days" : v}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {f.repeat === "weekly" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">On</span>
              <div className="flex gap-1.5" role="group" aria-label="Days of the week">
                {week.map((d) => {
                  const on = chosen.includes(d);
                  const name = format(addDays(new Date(2026, 0, 4), d), "EEEE");
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      aria-label={name}
                      title={name}
                      // At least one day has to stay chosen.
                      onClick={() => patch({ days: on ? (chosen.length > 1 ? chosen.filter((x) => x !== d) : chosen) : [...chosen, d] })}
                      className={cn(
                        "flex h-10 min-w-0 flex-1 items-center justify-center rounded-xl border text-[13px] font-medium transition-colors",
                        on ? "border-transparent text-white" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
                      )}
                      style={on ? { background: swatch(f.color).fg } : undefined}
                    >
                      {format(addDays(new Date(2026, 0, 4), d), "EEEEEE")}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {repeating && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Ends">
                {(id) => (
                  <Select
                    id={id}
                    value={f.until ? "date" : "never"}
                    onChange={(e) => patch({ until: e.target.value === "date" ? dayKey(addMonths(parseDay(f.date), 3)) : undefined })}
                  >
                    <option value="never">Never</option>
                    <option value="date">On a date</option>
                  </Select>
                )}
              </Field>
              {f.until && (
                <Field label="Last day">
                  {(id) => <DateField id={id} min={f.date} value={f.until ?? ""} onChange={(v) => v && patch({ until: v })} />}
                </Field>
              )}
            </div>
          )}

          {repeating && (
            <div className={cn("flex items-center gap-2 text-[13px]", endsBeforeStart ? "text-neg" : "text-muted")}>
              <RepeatIcon className="size-3.5 shrink-0" />
              {endsBeforeStart ? "The last day is before the first one." : repeatSummary({ ...f, date: inSeries ? series!.date : f.date, days: chosen }, weekStartsOn, { withStart: true })}
            </div>
          )}
        </div>

        {!allDay && (
          <div className="flex flex-col gap-1">
            <Switch label="Work session: time for my tasks" checked={!!f.forTasks} onChange={(forTasks) => patch({ forTasks: forTasks || undefined })} />
            <p className="text-[12px] text-muted">
              Once you have work sessions, Haven puts your work tasks inside them (instead of anywhere in your working hours), and counts that time once.
            </p>
          </div>
        )}

        <Field label="Color">{() => <ColorPicker value={f.color} onChange={(color) => patch({ color })} />}</Field>

        <Field label="Location">
          {(id) => (
            <Input id={id} value={f.location ?? ""} onChange={(e) => patch({ location: e.target.value })} placeholder="Optional" />
          )}
        </Field>

        <Field label="Notes">
          {(id) => (
            <Textarea id={id} value={f.notes ?? ""} onChange={(e) => patch({ notes: e.target.value })} placeholder="Optional" />
          )}
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
