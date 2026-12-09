import { useEffect, useState } from "react";
import { format, formatDistanceToNowStrict, isToday } from "date-fns";
import { Check, Flower2, Loader2, Pause, Play, Square, Trash2, Volume2, Wind, Headphones, Timer as TimerIcon, Bell } from "lucide-react";
import { Button, Card, CardHeader, Progress, Segmented, Select, Switch, Textarea } from "@/components/ui";
import { TimeField } from "@/components/pickers";
import { ask } from "@/components/confirm";
import { onAndroid } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useFocus } from "../store";
import { GUIDED, PATTERNS, STEP_WORDS, type Lang } from "./scripts";
import { AMBIENCES, lastDays, MOODS, setReminder, streak, useMeditation, type Kind } from "./store";
import { canSpeak, clearFinished, endMeditation, pauseMeditation, resumeMeditation, sentencesOf, speakerFor, startMeditation, useLive } from "./engine";
import { canUseNaturalVoice, MEDITATION_VOICES, prepareNaturalVoice, useNaturalVoice, warmNaturalVoice } from "./natural";

const ACCENT = "#2f8f83";
const LENGTHS = [1, 2, 3, 5, 10];
const TIMER_LENGTHS = [5, 10, 15, 20, 30, 45];

const mmss = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function MeditationTab() {
  const run = useLive((s) => !!s.run);
  const finished = useLive((s) => s.finished);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-6">{run ? <Running /> : finished ? <CheckOut /> : <Setup />}</div>
      <div className="flex flex-col gap-6">
        <TodayCard />
        <Recent />
        <SettingsCard />
      </div>
    </div>
  );
}

/* ---------- Choosing ---------- */

function Setup() {
  const prefs = useMeditation();
  const focusRunning = useFocus((s) => !!s.active?.runningSince);
  const [kind, setKind] = useState<Kind>("breathe");
  const [pattern, setPattern] = useState(PATTERNS[0].id);
  const [guided, setGuided] = useState(GUIDED[0].id);
  const [mood, setMood] = useState<number | undefined>();
  const lang = prefs.lang;

  const voiceState = useNaturalVoice();
  const speaker = prefs.voice ? speakerFor(lang) : null;
  useEffect(() => {
    if (speaker) void warmNaturalVoice(speaker);
  }, [speaker]);
  const start = async () => {
    // The natural voice: downloaded the first time, and its first sentence made before the bell.
    const natural = prefs.voice && kind !== "timer" ? speakerFor(lang) : null;
    const ref = kind === "breathe" ? pattern : kind === "guided" ? guided : "timer";
    if (natural) await prepareNaturalVoice(natural, sentencesOf(kind, ref, lang));
    if (kind === "breathe") {
      const p = PATTERNS.find((x) => x.id === pattern)!;
      startMeditation({ kind, ref: p.id, name: p.name[lang], length: prefs.breathMinutes * 60, settle: 3, moodBefore: mood, lang });
    } else if (kind === "timer") {
      startMeditation({ kind, ref: "timer", name: lang === "fr" ? "Méditation silencieuse" : "Silent sitting", length: prefs.timerMinutes * 60, settle: 10, moodBefore: mood, lang });
    } else {
      const g = GUIDED.find((x) => x.id === guided)!;
      startMeditation({ kind, ref: g.id, name: g.name[lang], length: g.length, settle: 3, moodBefore: mood, lang });
    }
  };

  return (
    <Card>
      <CardHeader title="Meditate" subtitle="A few quiet minutes. Breathe with a guide, sit in silence, or be talked through it." />
      <div className="flex flex-col gap-5 px-6 pb-6 pt-5">
        <Segmented<Kind>
          layoutId="meditation-kind"
          value={kind}
          onChange={setKind}
          className="w-full"
          options={[
            { value: "breathe", label: <span className="flex items-center gap-1.5"><Wind className="size-3.5" /> Breathe</span> },
            { value: "timer", label: <span className="flex items-center gap-1.5"><TimerIcon className="size-3.5" /> Timer</span> },
            { value: "guided", label: <span className="flex items-center gap-1.5"><Headphones className="size-3.5" /> Guided</span> },
          ]}
        />

        {kind === "breathe" && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {PATTERNS.map((p) => (
                <Choice key={p.id} on={pattern === p.id} onClick={() => setPattern(p.id)} title={p.name[lang]} body={p.for[lang]} detail={p.steps.map(([s, n]) => `${STEP_WORDS[s][lang].toLowerCase()} ${n}`).join(" · ")} />
              ))}
            </div>
            <Chips label="How long" values={LENGTHS} value={prefs.breathMinutes} unit="min" onChange={(breathMinutes) => prefs.set({ breathMinutes })} />
          </>
        )}

        {kind === "timer" && (
          <>
            <Chips label="How long" values={TIMER_LENGTHS} value={prefs.timerMinutes} unit="min" onChange={(timerMinutes) => prefs.set({ timerMinutes })} />
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <Bell className="size-4 text-muted" />
              <span className="text-muted">A bell to start and finish, and</span>
              <Select value={prefs.interval} onChange={(e) => prefs.set({ interval: Number(e.target.value) })} className="h-8 w-auto text-[13px]" aria-label="Interval bell">
                <option value={0}>no bell in between</option>
                {[1, 2, 5, 10].map((m) => (
                  <option key={m} value={m}>
                    a bell every {m} min
                  </option>
                ))}
              </Select>
            </div>
          </>
        )}

        {kind === "guided" && (
          <div className="grid gap-2 sm:grid-cols-2">
            {GUIDED.map((g) => (
              <Choice key={g.id} on={guided === g.id} onClick={() => setGuided(g.id)} title={g.name[lang]} body={g.about[lang]} detail={`${Math.round(g.length / 60)} min`} />
            ))}
          </div>
        )}

        <Ambience />

        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-muted">How do you feel right now? (optional)</span>
          <MoodPicker value={mood} onChange={setMood} lang={lang} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="max-w-sm text-[13px] text-muted">
            {focusRunning
              ? "A focus session is running: its sound pauses while you meditate."
              : kind === "guided" && !canSpeak()
                ? "This device can't speak: the guidance shows on screen."
                : "Sit comfortably. It keeps going if you look at something else in Haven."}
          </p>
          <Button variant="primary" onClick={() => void start()} disabled={voiceState.preparing}>
            {voiceState.preparing ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {voiceState.progress > 0 && voiceState.progress < 1 ? `Downloading the voice ${Math.round(voiceState.progress * 100)}%` : "Preparing the voice…"}
              </>
            ) : (
              <>
                <Play className="size-4" fill="currentColor" /> Begin
              </>
            )}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Choice({ on, onClick, title, body, detail }: { on: boolean; onClick: () => void; title: string; body: string; detail?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn("flex flex-col gap-1 rounded-2xl border p-4 text-left transition-colors", on ? "bg-surface" : "border-line hover:border-line-strong")}
      style={on ? { borderColor: ACCENT, boxShadow: `0 0 0 1px ${ACCENT}` } : undefined}
    >
      <span className="text-[14px] font-semibold">{title}</span>
      <span className="text-[13px] text-muted">{body}</span>
      {detail && <span className="text-[11px] text-faint">{detail}</span>}
    </button>
  );
}

function Chips({ label, values, value, unit, onChange }: { label: string; values: number[]; value: number; unit: string; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={cn("rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors", value === v ? "border-transparent text-white" : "border-line hover:border-line-strong")}
            style={value === v ? { background: ACCENT } : undefined}
          >
            {v} {unit}
          </button>
        ))}
      </div>
    </div>
  );
}

function Ambience() {
  const { ambience, volume, set } = useMeditation();
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-muted">Background</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {AMBIENCES.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => set({ ambience: a.id })}
            className={cn("rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors", ambience === a.id ? "border-ink bg-ink text-canvas" : "border-line hover:border-line-strong")}
          >
            {a.label}
          </button>
        ))}
        <span className="ml-1 flex items-center gap-2">
          <Volume2 className="size-4 text-muted" />
          <input type="range" min={0.05} max={1} step={0.05} value={volume} onChange={(e) => set({ volume: Number(e.target.value) })} aria-label="Volume" className="w-24 accent-[#2f8f83]" />
        </span>
      </div>
    </div>
  );
}

function MoodPicker({ value, onChange, lang }: { value?: number; onChange: (v: number | undefined) => void; lang: Lang }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {MOODS.map((m) => (
        <button
          key={m.value}
          type="button"
          onClick={() => onChange(value === m.value ? undefined : m.value)}
          className={cn("rounded-xl border px-3 py-1.5 text-[13px] font-medium transition-colors", value === m.value ? "border-transparent text-white" : "border-line text-muted hover:border-line-strong hover:text-ink")}
          style={value === m.value ? { background: ACCENT } : undefined}
        >
          {lang === "fr" ? m.fr : m.en}
        </button>
      ))}
    </div>
  );
}

/* ---------- During ---------- */

function Running() {
  const { run, elapsed, step, words } = useLive();
  if (!run) return null;
  const paused = !!run.pausedAt;
  const left = run.length - Math.max(0, elapsed);
  const settling = elapsed < 0;
  const done = Math.min(1, Math.max(0, elapsed) / run.length);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col items-center gap-6 px-6 pb-6 pt-8">
        <div className="text-center">
          <div className="text-[13px] font-medium text-muted">{run.name}</div>
          <div className="mt-1 text-[13px] tabular text-faint">{settling ? (run.lang === "fr" ? "Installez-vous…" : "Settle in…") : `${mmss(left)} ${run.lang === "fr" ? "restantes" : "left"}`}</div>
        </div>

        {run.kind === "breathe" ? (
          <BreathCircle step={settling ? null : step} paused={paused} lang={run.lang} elapsed={elapsed} />
        ) : (
          <Ring done={done} paused={paused} label={settling ? String(Math.ceil(-elapsed)) : mmss(left)} />
        )}

        {run.kind === "guided" && (
          <p className="min-h-[4.5rem] max-w-lg text-center font-serif text-[22px] leading-snug transition-opacity duration-700" key={words ?? ""}>
            {words ?? (run.lang === "fr" ? "Installez-vous confortablement." : "Make yourself comfortable.")}
          </p>
        )}
        {run.kind === "timer" && !settling && <p className="max-w-md text-center text-[14px] text-muted">{run.lang === "fr" ? "Restez avec le souffle. Quand l'esprit s'égare, revenez simplement." : "Stay with the breath. When the mind wanders, simply come back."}</p>}

        <div className="flex flex-wrap items-center justify-center gap-2">
          {paused ? (
            <Button variant="primary" onClick={resumeMeditation}>
              <Play className="size-4" fill="currentColor" /> Resume
            </Button>
          ) : (
            <Button variant="primary" onClick={pauseMeditation}>
              <Pause className="size-4" fill="currentColor" /> Pause
            </Button>
          )}
          <Button onClick={endMeditation}>
            <Square className="size-3.5" fill="currentColor" /> End
          </Button>
        </div>
      </div>
      <div className="border-t border-line px-6 py-5">
        <Ambience />
      </div>
    </Card>
  );
}

/** Grows as you breathe in, holds, and shrinks as you breathe out. */
function BreathCircle({ step, paused, lang, elapsed }: { step: { kind: string; length: number; at: number } | null; paused: boolean; lang: Lang; elapsed: number }) {
  // Full after breathing in (and while holding), small after breathing out.
  const SIZE: Record<string, number> = { in: 1, in2: 1.08, hold: 1, out: 0.55, rest: 0.55 };
  const scale = step ? SIZE[step.kind] : 0.55;
  const moving = !!step && !paused && (step.kind === "in" || step.kind === "in2" || step.kind === "out");
  const remaining = step ? Math.max(0, step.length - (elapsed - step.at)) : 0;
  return (
    <div className="relative flex size-[280px] items-center justify-center">
      <div className="absolute inset-0 rounded-full opacity-20" style={{ background: `radial-gradient(circle, ${ACCENT}, transparent 70%)` }} />
      <div
        className="absolute size-[240px] rounded-full"
        style={{
          background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${ACCENT} 55%, white), ${ACCENT})`,
          transform: `scale(${scale})`,
          transition: moving ? `transform ${step.length}s ease-in-out` : "transform 0.4s ease",
          opacity: paused ? 0.5 : 0.9,
        }}
      />
      <div className="relative text-center text-white drop-shadow">
        <div className="text-[22px] font-semibold">{step ? STEP_WORDS[step.kind as keyof typeof STEP_WORDS][lang] : lang === "fr" ? "Prêt" : "Ready"}</div>
        {step && <div className="mt-1 text-[15px] tabular opacity-90">{Math.ceil(remaining)}</div>}
      </div>
    </div>
  );
}

function Ring({ done, paused, label }: { done: number; paused: boolean; label: string }) {
  const R = 112;
  const C = 2 * Math.PI * R;
  return (
    <div className="relative size-[260px]">
      <svg viewBox="0 0 260 260" className="size-full -rotate-90">
        <circle cx="130" cy="130" r={R} fill="none" stroke="var(--sunken)" strokeWidth="8" />
        <circle cx="130" cy="130" r={R} fill="none" stroke={ACCENT} strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - done)} style={{ transition: "stroke-dashoffset 0.3s linear", opacity: paused ? 0.45 : 1 }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <Flower2 className="mb-2 size-6" style={{ color: ACCENT }} />
        <div className="font-serif text-5xl leading-none tabular">{label}</div>
        {paused && <div className="mt-2 text-[13px] text-muted">Paused</div>}
      </div>
    </div>
  );
}

/* ---------- After ---------- */

function CheckOut() {
  const finished = useLive((s) => s.finished)!;
  const lang = useMeditation((s) => s.lang);
  const add = useMeditation((s) => s.add);
  const [mood, setMood] = useState<number | undefined>();
  const [note, setNote] = useState("");
  const save = (withAnswers: boolean) => {
    add({ ...finished, ...(withAnswers ? { moodAfter: mood, note: note.trim() || undefined } : {}) });
    clearFinished();
  };
  const before = MOODS.find((m) => m.value === finished.moodBefore);
  return (
    <Card>
      <CardHeader title={lang === "fr" ? "Et maintenant ?" : "How do you feel now?"} subtitle={`${finished.minutes} min · ${finished.name}${before ? ` · before: ${lang === "fr" ? before.fr : before.en}` : ""}`} />
      <div className="flex flex-col gap-5 px-6 pb-6 pt-5">
        <MoodPicker value={mood} onChange={setMood} lang={lang} />
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={lang === "fr" ? "Qu'avez-vous remarqué ? (facultatif)" : "Anything you noticed? (optional)"} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => save(false)}>
            Skip
          </Button>
          <Button variant="primary" onClick={() => save(true)}>
            <Check className="size-4" /> Save
          </Button>
        </div>
      </div>
    </Card>
  );
}

/* ---------- Alongside ---------- */

function TodayCard() {
  const sittings = useMeditation((s) => s.sittings);
  const goal = useMeditation((s) => s.goal);
  const set = useMeditation((s) => s.set);
  const days = lastDays(sittings, 30);
  const today = days.at(-1)!.minutes;
  const run = streak(sittings);
  const top = Math.max(goal, ...days.map((d) => d.minutes));
  const calmer = sittings.filter((s) => s.moodBefore && s.moodAfter);
  const lift = calmer.length ? calmer.reduce((n, s) => n + (s.moodAfter! - s.moodBefore!), 0) / calmer.length : null;
  return (
    <Card>
      <CardHeader
        title="Today"
        subtitle={`${(() => {
          const n = sittings.filter((s) => isToday(s.start)).length;
          return `${n} sitting${n === 1 ? "" : "s"}`;
        })()}${run > 1 ? ` · ${run}-day streak` : ""}`}
        action={
          <Select value={goal} onChange={(e) => set({ goal: Number(e.target.value) })} className="h-8 w-36 text-[13px]" aria-label="Daily goal">
            {[5, 10, 15, 20, 30, 45, 60].map((g) => (
              <option key={g} value={g}>
                Goal {g} min
              </option>
            ))}
          </Select>
        }
      />
      <div className="flex flex-col gap-4 px-6 pb-6 pt-4">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-serif text-3xl">{today} min</span>
            <span className="text-[13px] text-muted">{today >= goal ? "Goal reached" : `${goal - today} min to go`}</span>
          </div>
          <Progress value={today / goal} color={ACCENT} />
        </div>
        <div className="flex h-14 items-end gap-[3px]" aria-label="Minutes over the last 30 days">
          {days.map((d, i) => (
            <div
              key={i}
              title={`${format(d.day, "EEE d MMM")}: ${d.minutes} min`}
              className="flex-1 rounded-sm"
              style={{ height: `${Math.max(d.minutes ? 8 : 4, (d.minutes / top) * 100)}%`, background: d.minutes ? ACCENT : "var(--sunken)", opacity: d.minutes >= goal ? 1 : d.minutes ? 0.55 : 1 }}
            />
          ))}
        </div>
        <div className="flex justify-between text-[11px] text-faint">
          <span>30 days ago</span>
          <span>Today</span>
        </div>
        {lift !== null && calmer.length >= 3 && (
          <p className="text-[12px] text-muted">
            On average you feel {lift > 0 ? `${lift.toFixed(1)} step${lift >= 1.5 ? "s" : ""} calmer` : "about the same"} after a sitting ({calmer.length} check-ins).
          </p>
        )}
      </div>
    </Card>
  );
}

function Recent() {
  const sittings = useMeditation((s) => s.sittings);
  const remove = useMeditation((s) => s.remove);
  const lang = useMeditation((s) => s.lang);
  if (!sittings.length) return null;
  const moodName = (v?: number) => {
    const m = MOODS.find((x) => x.value === v);
    return m ? (lang === "fr" ? m.fr : m.en) : null;
  };
  return (
    <Card>
      <CardHeader title="Recent sittings" />
      <ul className="flex flex-col px-3 pb-3 pt-2">
        {sittings.slice(0, 8).map((s) => (
          <li key={s.id} className="group flex items-start gap-3 rounded-xl px-3 py-2 hover:bg-sunken">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{s.name}</div>
              <div className="text-[12px] text-muted">
                {formatDistanceToNowStrict(s.start, { addSuffix: true })} · {s.minutes} min
                {s.moodBefore || s.moodAfter ? ` · ${moodName(s.moodBefore) ?? "?"} → ${moodName(s.moodAfter) ?? "?"}` : ""}
              </div>
              {s.note && <div className="mt-0.5 line-clamp-2 text-[12px] italic text-muted">“{s.note}”</div>}
            </div>
            <button
              onClick={async () => {
                if (await ask({ title: "Delete this sitting?", body: "It's removed from your minutes.", confirmLabel: "Delete", danger: true })) remove(s.id);
              }}
              aria-label="Delete sitting"
              className="rounded-lg p-1.5 text-muted opacity-0 hover:bg-surface hover:text-neg group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SettingsCard() {
  const prefs = useMeditation();
  const voiceFailed = useNaturalVoice((s) => s.failed);
  return (
    <Card>
      <CardHeader title="Settings" />
      <div className="flex flex-col gap-4 px-6 pb-6 pt-4">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="text-muted">Language of the guidance</span>
          <Segmented<Lang>
            layoutId="meditation-lang"
            value={prefs.lang}
            onChange={(lang) => prefs.set({ lang })}
            options={[
              { value: "en", label: "English" },
              { value: "fr", label: "Français" },
            ]}
          />
        </div>
        <Switch label={canSpeak() ? "Spoken guidance" : "Spoken guidance (not available on this device)"} checked={prefs.voice && canSpeak()} onChange={(voice) => prefs.set({ voice })} />
        {prefs.voice && canSpeak() && (
          <div className="flex flex-col gap-1 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted">Voice</span>
              <Select
                value={speakerFor(prefs.lang) ?? "device"}
                onChange={(e) => prefs.set({ speaker: { ...prefs.speaker, [prefs.lang]: e.target.value } })}
                className="h-9 w-56 text-[13px]"
                aria-label="Voice"
              >
                {canUseNaturalVoice() &&
                  MEDITATION_VOICES[prefs.lang].map((v) => (
                    <option key={v.id} value={v.id}>
                      Natural · {v.label}
                    </option>
                  ))}
                {typeof speechSynthesis !== "undefined" && <option value="device">This device's voice</option>}
              </Select>
            </div>
            {speakerFor(prefs.lang) && (
              <span className="text-[12px] text-faint">Made on this device. Downloaded once (about 90 MB), then works offline.</span>
            )}
            {voiceFailed && <span className="text-[12px] text-neg">The natural voice wasn't ready in time, so the device's voice took over. It keeps loading and takes over as soon as it's ready.</span>}
          </div>
        )}
        <Switch label="Breathing tones" checked={prefs.tones} onChange={(tones) => prefs.set({ tones })} />
        {onAndroid && <Switch label="Vibrate with each breath" checked={prefs.vibrate} onChange={(vibrate) => prefs.set({ vibrate })} />}
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <Switch label="Remind me every day" checked={!!prefs.reminder} onChange={(on) => setReminder(on ? (prefs.reminder?.time ?? "08:00") : null)} />
          {prefs.reminder && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className="text-muted">at</span>
              <TimeField value={prefs.reminder.time} onChange={(t) => t && setReminder(t)} className="h-9 w-36" compact aria-label="Reminder time" />
              <span className="text-[12px] text-faint">on your Calendar</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
