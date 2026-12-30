import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { format } from "date-fns";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowLeft, ArrowRight, BookOpen, GraduationCap, Headphones, ListChecks, NotebookPen, Sparkles, Timer, Wallet, X, type LucideIcon } from "lucide-react";
import { LockedHint } from "@/components/LockScreen";
import { parseDay } from "@/lib/dates";
import { useMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { hours } from "@/modules/focus/store";
import { Cover } from "@/modules/library/Cover";
import { buildRecap, isEmptyRecap, recapYear, recapYears, useRecapData, type Recap } from "./recap";

const n = (value: number) => value.toLocaleString();
const count = (value: number, one: string, many = `${one}s`) => `${n(value)} ${value === 1 ? one : many}`;
/** Long totals read better in whole hours. */
const time = (minutes: number) => (minutes >= 600 ? count(Math.round(minutes / 60), "hour") : hours(minutes));
const listOf = (names: string[], max = 3) => {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length < 2 ? shown.join("") : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
};

type Slide = { id: string; background: string; body: ReactNode };

/** The year in review, one full-screen page at a time. */
export function RecapPage() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const [params, setParams] = useSearchParams();
  const { data, locked } = useRecapData();
  const years = useMemo(() => recapYears(data), [data]);
  const asked = Number(params.get("year"));
  const usual = recapYear();
  const year = asked || (years.includes(usual) || !years.length ? usual : years[0]);
  const recap = useMemo(() => buildRecap(data, year), [data, year]);
  const slides = useSlides(recap, { years, locked, onYear: (y) => setParams({ year: String(y) }, { replace: true }) });

  const [at, setAt] = useState(0);
  const index = Math.min(at, slides.length - 1);
  const last = index === slides.length - 1;
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => (key === "default" ? navigate("/", { replace: true }) : navigate(-1)), [key, navigate]);
  const go = useCallback((by: 1 | -1) => setAt(Math.max(0, Math.min(slides.length - 1, index + by))), [index, slides.length]);

  useEffect(() => setAt(0), [year]);
  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = overflow);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog on top (the PIN pad) has the keyboard.
      if (document.querySelector('[aria-modal="true"]') || e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, close]);

  const slide = slides[index];
  // On top of everything, outside the page's own (animated) box.
  return createPortal(
    <MotionConfig reducedMotion="user">
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-label={`Your ${year} in Haven`}
        className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#1d1b2e] text-white outline-none"
        // Tapping the page moves on; its left edge goes back.
        onClick={(e) => {
          const el = e.target as HTMLElement;
          if (!e.currentTarget.contains(el) || el.closest("button, a, select, label, figure")) return;
          go(e.clientX < window.innerWidth * 0.3 ? -1 : 1);
        }}
      >
        <AnimatePresence initial={false}>
          <motion.div key={slide.id} className="absolute inset-0" style={{ background: slide.background }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} />
        </AnimatePresence>

        <div className="relative flex items-center gap-3 px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
          <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={index + 1} aria-label="Page">
            {slides.map((s, i) => (
              <span key={s.id} className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-white" : "bg-white/25")} />
            ))}
          </div>
          <button onClick={close} aria-label="Close" className="-mr-2 flex size-10 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white">
            <X className="size-5" />
          </button>
        </div>

        <div className="relative min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          <motion.div
            key={slide.id}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center gap-6 px-6 py-6 sm:px-8"
          >
            {slide.body}
          </motion.div>
        </div>

        <div className="relative mx-auto flex w-full max-w-2xl items-center justify-between px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:px-8">
          <button
            onClick={() => go(-1)}
            className={cn("flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white", index === 0 && "invisible")}
          >
            <ArrowLeft className="size-4" /> Back
          </button>
          <button onClick={() => (last ? close() : go(1))} className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#1b1a17] hover:bg-white/90">
            {last ? "Done" : "Next"} {!last && <ArrowRight className="size-4" />}
          </button>
        </div>
      </div>
    </MotionConfig>,
    document.body,
  );
}

function useSlides(r: Recap, { years, locked, onYear }: { years: number[]; locked: boolean; onYear: (year: number) => void }): Slide[] {
  const money = useMoney();
  const name = useSettings((s) => s.name).trim().split(/\s+/)[0];
  const slides: Slide[] = [];
  const empty = isEmptyRecap(r);
  // Looking back in December, or early in the next year: there's a new year to wish.
  const now = new Date();
  const fresh = r.year === now.getFullYear() || (r.year === now.getFullYear() - 1 && now.getMonth() < 2);
  const hint = locked && <LockedHint>Some modules are behind the privacy lock, so they're left out.</LockedHint>;

  slides.push({
    id: "intro",
    background: "linear-gradient(160deg, #2a2456, #6a4c93)",
    body: (
      <>
        <Eyebrow icon={Sparkles}>{r.soFar ? "The year so far" : "Your year in Haven"}</Eyebrow>
        <h1 className="font-serif text-[clamp(56px,16vw,120px)] leading-[0.95] tracking-tight">{r.year}</h1>
        <Lead>
          {empty
            ? `There's nothing from ${r.year} to look back on${locked ? " outside the locked modules" : r.soFar ? " yet" : ""}.`
            : `${name ? `${name}, here's` : "Here's"} what you did${r.activeDays ? `. You finished, wrote, read or listened to something on ${count(r.activeDays, "day")}` : ""}.`}
        </Lead>
        {(years.length > 1 || (empty && years.length > 0)) && (
          <label className="flex items-center gap-3 text-sm text-white/80">
            Look back on
            <select value={r.year} onChange={(e) => onYear(Number(e.target.value))} className="h-10 rounded-xl border border-white/30 bg-white/10 px-3 text-white [&>option]:text-black">
              {[...new Set([r.year, ...years])].sort((a, b) => b - a).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
        {hint}
      </>
    ),
  });
  if (empty) return slides;

  const { work, focus, reading, listening, learning, writing } = r;
  if (work)
    slides.push({
      id: "work",
      background: "linear-gradient(160deg, #1f2a5c, #4f4bb8)",
      body: (
        <>
          <Eyebrow icon={ListChecks}>Your days</Eyebrow>
          {work.tasks > 0 ? (
            <Big value={n(work.tasks)} label={work.tasks === 1 ? "task finished" : "tasks finished"} />
          ) : work.projects.length > 0 ? (
            <Big value={n(work.projects.length)} label={work.projects.length === 1 ? "project finished" : "projects finished"} />
          ) : (
            <Big value={n(work.events)} label={work.events === 1 ? "event on your calendar" : "events on your calendar"} />
          )}
          <Lead>
            {[
              work.tasks > 0 && `About ${time(work.minutes)} of work${work.topType ? `, most of it ${work.topType.toLowerCase()}` : ""}.`,
              (work.tasks > 0 || work.projects.length > 0) && work.events > 0 && `${count(work.events, "event")} on your calendar.`,
              work.projects.length > 0 && (work.tasks > 0 ? `You finished ${count(work.projects.length, "project")}: ${listOf(work.projects)}.` : `${listOf(work.projects)}.`),
            ]
              .filter(Boolean)
              .join(" ")}
          </Lead>
          {work.tasks > 0 && <Months title="Tasks finished each month" values={work.byMonth} label={n} year={r.year} />}
        </>
      ),
    });

  if (focus)
    slides.push({
      id: "focus",
      background: "linear-gradient(160deg, #5a2a16, #b4561f)",
      body: (
        <>
          <Eyebrow icon={Timer}>Focus and calm</Eyebrow>
          {focus.sessions > 0 ? <Big value={time(focus.minutes)} label="of focused time" /> : <Big value={time(focus.meditation)} label="of meditation" />}
          <Facts
            items={[
              focus.sessions > 0 && [n(focus.sessions), focus.sessions === 1 ? "focus session" : "focus sessions"],
              focus.best && [hours(focus.best.minutes), `on your best day, ${format(parseDay(focus.best.day), "d MMMM")}`],
              focus.streak > 1 && [count(focus.streak, "day"), "in a row, your longest streak"],
              focus.sittings > 0 && [n(focus.sittings), `${focus.sittings === 1 ? "meditation" : "meditations"}${focus.sessions > 0 ? `, ${time(focus.meditation)} in all` : ""}`],
            ]}
          />
        </>
      ),
    });

  if (reading)
    slides.push({
      id: "reading",
      background: "linear-gradient(160deg, #0f2f4c, #1f6f8f)",
      body: (
        <>
          <Eyebrow icon={BookOpen}>Reading</Eyebrow>
          {reading.books.length > 0 ? (
            <Big value={n(reading.books.length)} label={reading.books.length === 1 ? "book finished" : "books finished"} />
          ) : (
            <Big value={n(reading.highlights)} label={reading.highlights === 1 ? "passage highlighted" : "passages highlighted"} />
          )}
          {reading.books.length > 0 && (
            <>
              <div className="flex flex-wrap gap-3">
                {reading.books.slice(0, 8).map((b) => (
                  <div key={b.id} className="w-[72px] sm:w-[88px]" title={b.title}>
                    <Cover book={b} />
                  </div>
                ))}
              </div>
              <Lead>
                From {format(reading.books[0].finishedAt!, "d MMMM")} ({reading.books[0].title})
                {reading.books.length > 1 && <> to {format(reading.books.at(-1)!.finishedAt!, "d MMMM")} ({reading.books.at(-1)!.title})</>}.
                {reading.highlights > 0 && ` You highlighted ${count(reading.highlights, "passage")}.`}
              </Lead>
            </>
          )}
        </>
      ),
    });

  if (listening)
    slides.push({
      id: "listening",
      background: "linear-gradient(160deg, #3a1d52, #8a3fa8)",
      body: (
        <>
          <Eyebrow icon={Headphones}>Listening</Eyebrow>
          {listening.minutes > 0 ? <Big value={time(listening.minutes)} label="of podcasts and audiobooks" /> : <Big value={n(listening.episodes + listening.chapters)} label="episodes and chapters heard" />}
          <Facts
            items={[
              listening.episodes > 0 && [n(listening.episodes), listening.episodes === 1 ? "podcast episode finished" : "podcast episodes finished"],
              listening.chapters > 0 && [n(listening.chapters), listening.chapters === 1 ? "audiobook chapter finished" : "audiobook chapters finished"],
              listening.topShow && [listening.topShow, "the show you spent the most time with"],
            ]}
          />
        </>
      ),
    });

  if (learning)
    slides.push({
      id: "learning",
      background: "linear-gradient(160deg, #123f37, #2b7a63)",
      body: (
        <>
          <Eyebrow icon={GraduationCap}>Learning</Eyebrow>
          {learning.goals.length > 0 ? (
            <Big value={n(learning.goals.length)} label={learning.goals.length === 1 ? "goal reached" : "goals reached"} />
          ) : learning.finished > 0 ? (
            <Big value={n(learning.finished)} label={learning.finished === 1 ? "course, video or article finished" : "courses, videos and articles finished"} />
          ) : (
            <Big value={time(learning.minutes)} label="of study" />
          )}
          <Lead>
            {[
              learning.goals.length > 0 && `${listOf(learning.goals)}.`,
              learning.goals.length > 0 && learning.finished > 0 && `${count(learning.finished, "thing")} finished from your plans.`,
              (learning.goals.length > 0 || learning.finished > 0) && learning.minutes > 0 && `${time(learning.minutes)} of study logged.`,
            ]
              .filter(Boolean)
              .join(" ")}
          </Lead>
        </>
      ),
    });

  if (writing)
    slides.push({
      id: "writing",
      background: "linear-gradient(160deg, #4a3410, #9a6a1b)",
      body: (
        <>
          <Eyebrow icon={NotebookPen}>Notes and meetings</Eyebrow>
          {writing.notes > 0 ? (
            <Big value={n(writing.notes)} label={writing.notes === 1 ? "note written" : "notes written"} />
          ) : writing.meetings > 0 ? (
            <Big value={n(writing.meetings)} label={writing.meetings === 1 ? "meeting recorded" : "meetings recorded"} />
          ) : (
            <Big value={n(writing.drawings)} label={writing.drawings === 1 ? "drawing made" : "drawings made"} />
          )}
          <Facts
            items={[
              writing.notes > 0 && writing.words > 0 && [n(writing.words), writing.words === 1 ? "word in them" : "words in them"],
              writing.meetings > 0 && [writing.meetingMinutes ? time(writing.meetingMinutes) : n(writing.meetings), writing.meetingMinutes ? `recorded over ${count(writing.meetings, "meeting")}` : writing.meetings === 1 ? "meeting" : "meetings"],
              writing.drawings > 0 && [n(writing.drawings), writing.drawings === 1 ? "drawing in Paint" : "drawings in Paint"],
            ]}
          />
        </>
      ),
    });

  const cash = r.money;
  if (cash)
    slides.push({
      id: "money",
      background: "linear-gradient(160deg, #0d3b36, #1c7f6c)",
      body: (
        <>
          <Eyebrow icon={Wallet}>Money</Eyebrow>
          {cash.net > 0 ? <Big value={money(cash.net, { compact: true })} label="more came in than went out" /> : <Big value={money(cash.expense, { compact: true })} label="spent over the year" />}
          <Facts
            items={[
              cash.income > 0 && [money(cash.income), "came in"],
              cash.expense > 0 && [money(cash.expense), "went out"],
              cash.top && [cash.top.name, `your biggest category, ${money(cash.top.amount)}`],
            ]}
          />
          {cash.expense > 0 && <Months title="Spending each month" values={cash.byMonth} label={(v) => money(v, { compact: true })} year={r.year} />}
        </>
      ),
    });

  const tiles: ([string, string] | false | null | undefined)[] = [
    r.activeDays > 0 && [n(r.activeDays), r.activeDays === 1 ? "active day" : "active days"],
    work && work.tasks > 0 && [n(work.tasks), work.tasks === 1 ? "task finished" : "tasks finished"],
    focus && focus.minutes > 0 && [time(focus.minutes), "focused"],
    focus && focus.meditation > 0 && [time(focus.meditation), "of meditation"],
    reading && reading.books.length > 0 && [n(reading.books.length), reading.books.length === 1 ? "book finished" : "books finished"],
    listening && listening.minutes > 0 && [time(listening.minutes), "of listening"],
    learning && learning.goals.length > 0 && [n(learning.goals.length), learning.goals.length === 1 ? "goal reached" : "goals reached"],
    writing && writing.notes > 0 && [n(writing.notes), writing.notes === 1 ? "note written" : "notes written"],
  ];
  slides.push({
    id: "end",
    background: "linear-gradient(160deg, #1d1b2e, #54406f)",
    body: (
      <>
        <Eyebrow icon={Sparkles}>{r.soFar ? `${r.year} so far` : "In short"}</Eyebrow>
        <h2 className="font-serif text-[clamp(36px,9vw,60px)] leading-[1.05]">{r.soFar ? "Keep going." : fresh ? `Here's to ${r.year + 1}${name ? `, ${name}` : ""}.` : `That was your ${r.year}.`}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.filter((t) => !!t).map(([value, label]) => (
            <div key={label} className="rounded-2xl bg-white/10 p-4">
              <div className="font-serif text-[26px] leading-none">{value}</div>
              <div className="mt-1.5 text-[13px] text-white/75">{label}</div>
            </div>
          ))}
        </div>
        <p className="text-[13px] text-white/75">This recap was worked out on your device, just for you. Haven doesn't send it anywhere.</p>
        {hint}
      </>
    ),
  });
  return slides;
}

/* ---------- Pieces ---------- */

function Eyebrow({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-white/80">
      <Icon className="size-4" /> {children}
    </div>
  );
}

function Big({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="break-words font-serif text-[clamp(52px,14vw,104px)] leading-[0.95] tracking-tight">{value}</div>
      <div className="mt-2 text-xl text-white/90">{label}</div>
    </div>
  );
}

const Lead = ({ children }: { children: ReactNode }) => (children ? <p className="max-w-xl text-[17px] leading-relaxed text-white/85">{children}</p> : null);

function Facts({ items }: { items: ([string, string] | false | null | undefined | "")[] }) {
  const shown = items.filter((i) => !!i);
  if (!shown.length) return null;
  return (
    <ul className="flex flex-col gap-4">
      {shown.map(([value, label]) => (
        <li key={label}>
          <div className="font-serif text-[28px] leading-tight">{value}</div>
          <div className="text-[15px] text-white/80">{label}</div>
        </li>
      ))}
    </ul>
  );
}

/** Twelve bars, one a month: the highest is labelled, and the others show their value when pointed at. */
function Months({ title, values, label, year }: { title: string; values: number[]; label: (v: number) => string; year: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...values);
  const peak = values.indexOf(max);
  const shown = hover ?? peak;
  const month = (i: number, style: "narrow" | "long") => new Date(year, i, 1).toLocaleDateString(undefined, { month: style });
  return (
    <figure>
      <figcaption className="text-[13px] text-white/80">
        {title}
        <span className="ml-2 text-white">
          {month(shown, "long")}: {label(values[shown])}
        </span>
      </figcaption>
      <div className="mt-3 flex h-28 items-end border-b border-white/30" onMouseLeave={() => setHover(null)} aria-hidden>
        {values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
            <motion.div
              className={cn("w-full max-w-5 rounded-t-[4px] bg-white transition-opacity", shown === i ? "opacity-100" : "opacity-50")}
              style={{ marginInline: 2 }}
              initial={{ height: 0 }}
              animate={{ height: `${(v / max) * 100}%` }}
              transition={{ type: "spring", bounce: 0, duration: 0.7, delay: 0.15 + i * 0.03 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex text-[11px] text-white/75" aria-hidden>
        {values.map((_, i) => (
          <span key={i} className="flex-1 text-center">
            {month(i, "narrow")}
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {values.map((v, i) => (
          <li key={i}>
            {month(i, "long")}: {label(v)}
          </li>
        ))}
      </ul>
    </figure>
  );
}
