import { useMemo } from "react";
import { addDays, eachDayOfInterval } from "date-fns";
import { dayKey, parseDay, todayKey } from "@/lib/dates";
import type { Cents } from "@/lib/money";
import { useLocked } from "@/lib/lock";
import { occursOn, taskTypes, toMinutes, useCalendar, type CalendarEvent, type PlannerPrefs, type Project, type Task } from "@/modules/calendar/store";
import { totals, spendByCategory, useFinance, type Category, type Transaction } from "@/modules/finances/store";
import { minutesByDay, useFocus, type Session } from "@/modules/focus/store";
import { useMeditation, type Sitting } from "@/modules/focus/meditation/store";
import { useAnnotations, type Annotation } from "@/modules/library/annotations";
import { useLibrary, type Book } from "@/modules/library/store";
import { isDone, useLearning, type Goal, type Resource } from "@/modules/learning/store";
import { useMeetings, type Meeting } from "@/modules/meetings/store";
import { useNotes, type Note } from "@/modules/notes/store";
import { usePaint, type Drawing } from "@/modules/paint/store";
import { usePodcasts, type Listen, type Show } from "@/modules/podcasts/store";

/*
 * The year in review: what you did in Haven over a year, worked out on this device from what's already here.
 * Nothing is sent anywhere. Modules behind the privacy lock are left out until it's opened, and the Vault and
 * Decisions (encrypted) are never part of it.
 */

/** What it's worked out from; a locked module's part is empty. */
export type RecapData = {
  events: CalendarEvent[];
  tasks: Task[];
  /** Every task, for telling which learning material was finished (never shown) */
  allTasks: Task[];
  projects: Project[];
  prefs: PlannerPrefs | undefined;
  sessions: Session[];
  sittings: Sitting[];
  books: Book[];
  annotations: Annotation[];
  listens: Record<string, Listen>;
  shows: Show[];
  goals: Goal[];
  resources: Resource[];
  notes: Note[];
  drawings: Drawing[];
  meetings: Meeting[];
  transactions: Transaction[];
  categories: Category[];
};

export type Recap = {
  year: number;
  /** The year isn't nearly over yet */
  soFar: boolean;
  /** Days with something finished, written, read or listened to */
  activeDays: number;
  /** topType: what most of the time went to, if one type did */
  work: { tasks: number; minutes: number; topType?: string; byMonth: number[]; projects: string[]; events: number } | null;
  focus: { minutes: number; sessions: number; best?: { day: string; minutes: number }; streak: number; meditation: number; sittings: number } | null;
  reading: { books: Book[]; highlights: number } | null;
  listening: { episodes: number; chapters: number; minutes: number; topShow?: string } | null;
  learning: { goals: string[]; finished: number; minutes: number } | null;
  writing: { notes: number; words: number; drawings: number; meetings: number; meetingMinutes: number } | null;
  money: { income: Cents; expense: Cents; net: Cents; top?: { name: string; amount: Cents }; byMonth: Cents[] } | null;
};

const months = () => Array<number>(12).fill(0);
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

/** Audiobook chapters share the podcasts' list: from the Internet Archive ("ia:") or made from your own books ("book:"). */
const isChapter = (id: string) => id.startsWith("ia:") || id.startsWith("book:");

/** The key with the highest total. */
function top(map: Map<string, number>) {
  let best: [string, number] | undefined;
  for (const e of map) if (!best || e[1] > best[1]) best = e;
  return best;
}

const add = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) ?? 0) + n);

/** The longest run of days in a row. */
export function longestRun(days: Iterable<string>) {
  const set = new Set(days);
  let best = 0;
  for (const d of set) {
    if (set.has(dayKey(addDays(parseDay(d), -1)))) continue;
    let n = 1;
    while (set.has(dayKey(addDays(parseDay(d), n)))) n++;
    best = Math.max(best, n);
  }
  return best;
}

const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** How long a finished task took: the time it had on the calendar, or its planned length. */
const timeOf = (t: Task) => sum((t.done?.slots ?? []).map((s) => Math.max(0, toMinutes(s.end) - toMinutes(s.start)))) || t.duration;

export function buildRecap(d: RecapData, year: number, today = todayKey()): Recap {
  const from = `${year}-01-01`;
  const last = `${year}-12-31`;
  const to = today < last ? today : last;
  const start = parseDay(from).getTime();
  const end = addDays(parseDay(to), 1).getTime();
  const during = (at: number | undefined): at is number => !!at && at >= start && at < end;
  const active = new Set<string>();
  const mark = (at: number) => active.add(dayKey(new Date(at)));

  // Tasks and calendar
  const done = d.tasks.filter((t) => during(t.done?.at));
  const byMonth = months();
  const byType = new Map<string, number>();
  for (const t of done) {
    mark(t.done!.at);
    byMonth[new Date(t.done!.at).getMonth()]++;
    add(byType, t.type, timeOf(t));
  }
  const projects = d.projects.filter((p) => p.status === "done" && during(p.doneAt)).map((p) => p.name);
  let events = 0;
  if (from <= to && d.events.length) {
    // Work sessions are time set aside for tasks, which are counted already.
    const real = d.events.filter((e) => !e.forTasks);
    for (const day of eachDayOfInterval({ start: parseDay(from), end: parseDay(to) })) {
      const key = dayKey(day);
      for (const e of real) if (occursOn(e, key, day)) events++;
    }
  }
  const worked = sum(done.map(timeOf));
  // "Most of it" has to be true: only a type with more than half of the time is named.
  const main = top(byType);
  const topType = main && main[1] > worked / 2 ? taskTypes(d.prefs)[main[0]]?.label : undefined;

  // Focus and meditation
  const sessions = d.sessions.filter((s) => s.focused >= 1 && during(s.start));
  const sittings = d.sittings.filter((s) => during(s.start));
  for (const s of [...sessions, ...sittings]) mark(s.start);
  const focusDays = minutesByDay(sessions);
  const best = top(focusDays);

  // Reading
  const books = d.books.filter((b) => b.status === "finished" && during(b.finishedAt)).sort((a, b) => a.finishedAt! - b.finishedAt!);
  const highlights = d.annotations.filter((a) => during(a.createdAt));
  books.forEach((b) => mark(b.finishedAt!));
  highlights.forEach((a) => mark(a.createdAt));

  // Listening: podcast episodes and audiobook chapters
  const heard = Object.entries(d.listens).filter(([, l]) => during(l.updatedAt) && (l.played || l.position > 0));
  const byShow = new Map<string, number>();
  let episodes = 0;
  let chapters = 0;
  let seconds = 0;
  for (const [id, l] of heard) {
    mark(l.updatedAt);
    const length = l.played ? (l.duration ?? 0) : l.position;
    seconds += length;
    if (isChapter(id)) {
      if (l.played) chapters++;
      continue;
    }
    if (l.played) episodes++;
    const show = d.shows.find((s) => id.startsWith(`${s.id}:`));
    if (show) add(byShow, show.title, length);
  }
  const topShow = top(byShow);

  // Learning
  const goals = d.goals.filter((g) => g.status === "done" && during(g.doneAt)).map((g) => g.title);
  const finished = d.resources.filter((r) => isDone(r, d.allTasks) && during(r.doneAt ?? d.allTasks.find((t) => t.id === r.taskId)?.done?.at)).length;
  const logs = d.goals.flatMap((g) => g.logs).filter((l) => during(l.at));
  logs.forEach((l) => mark(l.at));

  // Notes, drawings and meetings
  const notes = d.notes.filter((n) => during(n.createdAt));
  const drawings = d.drawings.filter((x) => during(x.createdAt));
  const meetings = d.meetings.filter((m) => during(m.startedAt));
  for (const x of [...notes, ...drawings]) mark(x.createdAt);
  meetings.forEach((m) => mark(m.startedAt));

  // Money
  const txs = d.transactions.filter((t) => t.date >= from && t.date <= to);
  const { income, expense, net } = totals(txs);
  const spentByMonth = months();
  for (const t of txs) if (t.kind === "expense") spentByMonth[Number(t.date.slice(5, 7)) - 1] += t.amount;
  const topCategory = top(spendByCategory(txs));

  const minutes = Math.round(seconds / 60);
  const logged = sum(logs.map((l) => l.minutes));
  return {
    year,
    soFar: today < `${year}-12-15`,
    activeDays: active.size,
    work:
      done.length || projects.length || events
        ? { tasks: done.length, minutes: worked, topType, byMonth, projects, events }
        : null,
    focus:
      sessions.length || sittings.length
        ? {
            minutes: sum(sessions.map((s) => s.focused)),
            sessions: sessions.length,
            best: best && { day: best[0], minutes: best[1] },
            streak: longestRun(focusDays.keys()),
            meditation: Math.round(sum(sittings.map((s) => s.minutes))),
            sittings: sittings.length,
          }
        : null,
    reading: books.length || highlights.length ? { books, highlights: highlights.length } : null,
    listening: episodes || chapters || minutes ? { episodes, chapters, minutes, topShow: topShow?.[1] ? topShow[0] : undefined } : null,
    learning: goals.length || finished || logged ? { goals, finished, minutes: logged } : null,
    writing:
      notes.length || drawings.length || meetings.length
        ? {
            notes: notes.length,
            words: sum(notes.map((n) => words(n.body))),
            drawings: drawings.length,
            meetings: meetings.length,
            meetingMinutes: Math.round(sum(meetings.map((m) => m.recorded)) / 60_000),
          }
        : null,
    money:
      income || expense
        ? {
            income,
            expense,
            net,
            top: topCategory && { name: d.categories.find((c) => c.id === topCategory[0])?.name ?? "Other", amount: topCategory[1] },
            byMonth: spentByMonth,
          }
        : null,
  };
}

export const isEmptyRecap = (r: Recap) => !r.work && !r.focus && !r.reading && !r.listening && !r.learning && !r.writing && !r.money;

/** The years there's something to look back on, newest first. */
export function recapYears(d: RecapData, today = todayKey()) {
  const years = new Set<number>();
  const at = (...ts: (number | undefined)[]) => ts.forEach((t) => t && years.add(new Date(t).getFullYear()));
  at(
    ...d.tasks.map((t) => t.done?.at),
    ...d.projects.map((p) => p.doneAt),
    ...d.sessions.map((s) => s.start),
    ...d.sittings.map((s) => s.start),
    ...d.books.map((b) => b.finishedAt),
    ...d.annotations.map((a) => a.createdAt),
    ...Object.values(d.listens).map((l) => l.updatedAt),
    ...d.goals.map((g) => g.doneAt),
    ...d.resources.map((r) => r.doneAt),
    ...d.goals.flatMap((g) => g.logs.map((l) => l.at)),
    ...d.notes.map((n) => n.createdAt),
    ...d.drawings.map((x) => x.createdAt),
    ...d.meetings.map((m) => m.startedAt),
  );
  for (const x of [...d.transactions, ...d.events]) years.add(Number(x.date.slice(0, 4)));
  const now = Number(today.slice(0, 4));
  return [...years].filter((y) => y > 1970 && y <= now).sort((a, b) => b - a);
}

/** The year to look back on: this one in December, last year's until then. */
export const recapYear = (now = new Date()) => (now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1);

/** From mid-December to the end of January, Today offers it. */
export const recapSeason = (now = new Date()) => (now.getMonth() === 11 && now.getDate() >= 15) || now.getMonth() === 0;

const NONE: never[] = [];

/** Everything the recap needs, without what's behind the privacy lock. `locked`: something was left out. */
export function useRecapData(): { data: RecapData; locked: boolean } {
  const calendar = useCalendar();
  const sessions = useFocus((s) => s.sessions);
  const sittings = useMeditation((s) => s.sittings);
  const books = useLibrary((s) => s.books);
  const annotations = useAnnotations((s) => s.items);
  const { listens, shows } = usePodcasts();
  const { goals, resources } = useLearning();
  const notes = useNotes((s) => s.notes);
  const drawings = usePaint((s) => s.drawings);
  const meetings = useMeetings((s) => s.meetings);
  const { transactions, categories } = useFinance();

  const calendarLocked = useLocked("calendar");
  const projectsLocked = useLocked("projects");
  const focusLocked = useLocked("focus");
  const libraryLocked = useLocked("library");
  const podcastsLocked = useLocked("podcasts");
  const audiobooksLocked = useLocked("audiobooks");
  const learningLocked = useLocked("learning");
  const notesLocked = useLocked("notes");
  const paintLocked = useLocked("paint");
  const meetingsLocked = useLocked("meetings");
  const moneyLocked = useLocked("finances");

  const { events, tasks, projects, prefs } = calendar;
  const data = useMemo<RecapData>(
    () => ({
      events: calendarLocked ? NONE : events,
      // Tasks of projects show in both places: either lock hides them.
      tasks: calendarLocked ? NONE : projectsLocked ? tasks.filter((t) => !t.projectId) : tasks,
      allTasks: tasks,
      projects: projectsLocked ? NONE : projects,
      prefs,
      sessions: focusLocked ? NONE : sessions,
      sittings: focusLocked ? NONE : sittings,
      books: libraryLocked ? NONE : books,
      annotations: libraryLocked ? NONE : annotations,
      listens: Object.fromEntries(Object.entries(listens).filter(([id]) => (isChapter(id) ? !audiobooksLocked : !podcastsLocked))),
      shows: podcastsLocked ? NONE : shows,
      goals: learningLocked ? NONE : goals,
      resources: learningLocked ? NONE : resources,
      notes: notesLocked ? NONE : notes,
      drawings: paintLocked ? NONE : drawings,
      meetings: meetingsLocked ? NONE : meetings,
      transactions: moneyLocked ? NONE : transactions,
      categories,
    }),
    [events, tasks, projects, prefs, sessions, sittings, books, annotations, listens, shows, goals, resources, notes, drawings, meetings, transactions, categories, calendarLocked, projectsLocked, focusLocked, libraryLocked, podcastsLocked, audiobooksLocked, learningLocked, notesLocked, paintLocked, meetingsLocked, moneyLocked],
  );
  const locked = calendarLocked || projectsLocked || focusLocked || libraryLocked || podcastsLocked || audiobooksLocked || learningLocked || notesLocked || paintLocked || meetingsLocked || moneyLocked;
  return { data, locked };
}
