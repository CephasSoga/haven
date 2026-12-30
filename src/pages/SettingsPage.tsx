import { useRef, useState, type ReactNode } from "react";
import { ask } from "@/components/confirm";
import { Check, Download, Eye, EyeOff, Monitor, Moon, Sparkles, Sun, Upload } from "lucide-react";
import { Button, Card, Input, PageHeader, Segmented, Select, Switch } from "@/components/ui";
import { sampleEvents, sampleFinances, sampleNotes, sampleTasks } from "@/lib/sample";
import { THEMES, useSettings, type Theme } from "@/store/settings";
import { cn } from "@/lib/utils";
import { LockedSection, PrivacyLockSection } from "@/components/PrivacyLock";
import { LegalLink } from "@/components/LegalLinks";
import { useCalendar } from "@/modules/calendar/store";
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, useFinance } from "@/modules/finances/store";
import { fromPages, useNotes } from "@/modules/notes/store";
import { readVaultFile, useVault } from "@/modules/vault/store";
import { useLibrary } from "@/modules/library/store";
import { clearFiles } from "@/modules/library/files";
import { useFeed } from "@/modules/feed/store";
import { useMeetings } from "@/modules/meetings/store";
import { useSubscriptions } from "@/modules/subscriptions/store";
import { useReleases } from "@/modules/releases/store";
import { readDecisionsFile, useDecisions } from "@/modules/decisions/store";
import { useFocus } from "@/modules/focus/store";
import { useMeditation } from "@/modules/focus/meditation/store";
import { useAnnotations } from "@/modules/library/annotations";
import { usePodcasts } from "@/modules/podcasts/store";
import { useShelf } from "@/modules/audiobooks/store";
import { useLearning } from "@/modules/learning/store";
import { AI_PROVIDERS, explain, OWN_KEY_PROVIDERS, testConnection, useAi, type OwnKeyProvider } from "@/lib/ai";
import { callFunction, openBilling, refreshPlan, resetDay, usePlan } from "@/lib/plan";
import { useNavigate, useSearchParams } from "react-router";
import { AuthProblem, changePassword, cloudEnabled, endSession, signIn, useAuth } from "@/lib/cloud";
import { signOutAndClear, syncNow, useSync } from "@/lib/sync";
import { formatDistanceToNowStrict } from "date-fns";
import { BellRing, CloudCheck, CloudOff, LogOut, Mic, RefreshCw, Trash2 } from "lucide-react";
import { STT_PROVIDERS, testStt, useStt, type SttProvider } from "@/modules/meetings/stt";
import { useEffect } from "react";
import { askNotificationPermission, notificationPermission, notify, type Permission } from "@/lib/notify";
import { APP_VERSION, inApp, onAndroid } from "@/lib/platform";
import { onDesktopApp, setStartsWithComputer, startsWithComputer } from "@/lib/desktop";
import { RELEASES, canUpdate, checkForUpdate, installUpdate, useUpdates } from "@/lib/updates";

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "XAF", "XOF", "NGN", "MAD", "JPY"];

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line px-6 py-5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="font-medium">{title}</div>
        {hint && <div className="mt-0.5 text-[13px] text-muted">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">{title}</h2>
      <Card>{children}</Card>
    </section>
  );
}

export function SettingsPage() {
  const settings = useSettings();
  const calendar = useCalendar();
  const finance = useFinance();
  const notes = useNotes();
  const vault = useVault();
  const library = useLibrary();
  const feed = useFeed();
  const meetings = useMeetings();
  const subscriptions = useSubscriptions();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const navigate = useNavigate();

  const flash = (m: string) => {
    setMessage(m);
    setTimeout(() => setMessage(null), 3500);
  };

  const exportData = () => {
    const data = {
      app: "haven",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: { name: settings.name, theme: settings.theme, currency: settings.currency, weekStartsOn: settings.weekStartsOn },
      calendar: { events: calendar.events, tasks: calendar.tasks, prefs: calendar.prefs, projects: calendar.projects, templates: calendar.templates },
      finances: { accounts: finance.accounts, categories: finance.categories, transactions: finance.transactions, rules: finance.rules, bills: finance.bills, defaultAccountId: finance.defaultAccountId },
      notes: { notes: notes.notes, groups: notes.groups },
      // Already encrypted — the backup never contains vault contents in the clear.
      vault: readVaultFile(),
      // Encrypted too, with the Decisions password.
      decisions: readDecisionsFile(),
      // Shelf and reading progress; the book files themselves stay in this browser.
      library: { books: library.books },
      feed: { interests: feed.interests, time: feed.time, perInterest: feed.perInterest, auto: feed.auto, editions: feed.editions },
      meetings: { meetings: meetings.meetings },
      subscriptions: { subs: subscriptions.subs, dismissed: subscriptions.dismissed },
      releases: (({ kinds, genres, follows, platforms }) => ({ kinds, genres, follows, platforms }))(useReleases.getState()),
      focus: (({ sessions, goal }) => ({ sessions, goal }))(useFocus.getState()),
      meditation: (({ sittings, goal }) => ({ sittings, goal }))(useMeditation.getState()),
      annotations: { items: useAnnotations.getState().items },
      podcasts: (({ shows, listens, queue, speed }) => ({ shows, listens, queue, speed }))(usePodcasts.getState()),
      audiobooks: { books: useShelf.getState().books },
      learning: (({ goals, resources }) => ({ goals, resources }))(useLearning.getState()),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `haven-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    flash("Backup downloaded.");
  };

  const importData = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== "haven") throw new Error("Not a Haven backup");
      if (!(await ask({ title: "Restore this backup?", body: "Everything in Haven will be replaced with the contents of the backup file.", confirmLabel: "Restore", danger: true }))) return;
      if (data.settings) settings.set(data.settings);
      calendar.replaceAll({
        events: data.calendar?.events ?? [],
        tasks: data.calendar?.tasks ?? [],
        prefs: data.calendar?.prefs,
        projects: data.calendar?.projects ?? [],
        templates: data.calendar?.templates ?? [],
      });
      finance.replaceAll({
        accounts: data.finances?.accounts ?? DEFAULT_ACCOUNTS,
        categories: data.finances?.categories ?? DEFAULT_CATEGORIES,
        transactions: data.finances?.transactions ?? [],
        rules: data.finances?.rules ?? [],
        bills: data.finances?.bills ?? [],
        defaultAccountId: data.finances?.defaultAccountId,
      });
      // Backups made while Notes used block pages hold `pages`; convert them back to notes.
      notes.replaceAll(data.notes?.notes ?? fromPages(data.notes?.pages ?? []), data.notes?.groups ?? []);
      if (data.vault?.app === "haven-vault") vault.restore(data.vault);
      if (data.decisions?.app === "haven-decisions") void useDecisions.getState().restore(data.decisions);
      if (data.library?.books) library.replaceAll(data.library.books);
      if (data.feed) useFeed.setState({ ...data.feed, running: false, error: null });
      if (data.meetings?.meetings) meetings.replaceAll(data.meetings.meetings);
      if (data.subscriptions?.subs) useSubscriptions.setState({ subs: data.subscriptions.subs, dismissed: data.subscriptions.dismissed ?? [] });
      if (data.releases?.genres) useReleases.setState({ kinds: data.releases.kinds, genres: data.releases.genres, follows: data.releases.follows ?? {}, platforms: data.releases.platforms ?? null });
      if (data.audiobooks?.books) useShelf.setState({ books: data.audiobooks.books });
      if (data.learning?.goals) useLearning.getState().replaceAll({ goals: data.learning.goals, resources: data.learning.resources ?? [] });
      if (data.podcasts?.shows) usePodcasts.setState({ shows: data.podcasts.shows, listens: data.podcasts.listens ?? {}, queue: data.podcasts.queue ?? [], speed: data.podcasts.speed ?? 1 });
      if (data.annotations?.items) useAnnotations.setState({ items: data.annotations.items });
      if (data.focus?.sessions) useFocus.setState({ sessions: data.focus.sessions, goal: data.focus.goal ?? 180 });
      if (data.meditation?.sittings) useMeditation.setState({ sittings: data.meditation.sittings, goal: data.meditation.goal ?? 10 });
      flash("Backup restored.");
    } catch (e) {
      flash(`Couldn't read that file: ${(e as Error).message}`);
    }
  };

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <PageHeader eyebrow="Haven" title="Settings" />

      {cloudEnabled && <AccountSection />}

      <Section title="You">
        <Row title="Your name" hint="Used to greet you on the Today page">
          <Input value={settings.name} onChange={(e) => settings.set({ name: e.target.value })} placeholder="Your name" className="sm:w-60" />
        </Row>
        <Row title="Year recap" hint="Look back on what you did in Haven, year by year. It's worked out on this device.">
          <Button onClick={() => navigate("/recap")}>
            <Sparkles className="size-4" /> Open
          </Button>
        </Row>
      </Section>

      <RemindersSection />

      <AiSection />

      <TranscriptionSection />

      {onDesktopApp && <DesktopSection />}

      <Section title="Appearance">
        <div className="flex flex-col gap-3 px-6 py-5">
          <div>
            <div className="text-sm font-medium">Theme</div>
            <div className="text-[13px] text-muted">Auto follows your device: Light by day, Dark at night.</div>
          </div>
          <ThemePicker value={settings.theme} onChange={(theme) => settings.set({ theme })} />
        </div>
      </Section>

      <Section title="Preferences">
        <Row title="Currency" hint="How amounts are displayed">
          <Select value={settings.currency} onChange={(e) => settings.set({ currency: e.target.value })} className="sm:w-40">
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Row>
        <Row title="Week starts on">
          <Segmented
            layoutId="week-start"
            value={String(settings.weekStartsOn)}
            onChange={(v) => settings.set({ weekStartsOn: Number(v) as 0 | 1 })}
            options={[
              { value: "1", label: "Monday" },
              { value: "0", label: "Sunday" },
            ]}
          />
        </Row>
      </Section>

      <PrivacyLockSection />

      <Section title="Your data">
        <LockedSection what="Back up, restore and erase">
        <Row title="Back up" hint="Your data lives only in this browser. The backup includes your vault (still encrypted) and reading progress, but not book files.">
          <Button onClick={exportData}>
            <Download className="size-4" /> Export
          </Button>
        </Row>
        <Row title="Restore" hint="Replace everything with a backup file">
          <Button onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Import
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importData(f);
              e.target.value = "";
            }}
          />
        </Row>
        <Row title="Sample data" hint="Fill Haven with realistic examples to explore">
          <Button
            onClick={async () => {
              if (!(await ask({ title: "Load sample data?", body: "Your calendar, finances and notes will be replaced with sample data.", confirmLabel: "Load samples", danger: true }))) return;
              finance.replaceAll(sampleFinances());
              calendar.replaceAll({ events: sampleEvents(new Date(), settings.weekStartsOn), tasks: sampleTasks() });
              notes.replaceAll(sampleNotes());
              flash("Sample data loaded.");
            }}
          >
            Load samples
          </Button>
        </Row>
        <Row title="Erase everything" hint={cloudEnabled ? "Deletes everything — calendar, finances, notes, vault, library — from your account and all your devices" : "Deletes everything: calendar, finances, notes, your vault and your library"}>
          <Button
            variant="danger"
            onClick={async () => {
              if (!(await ask({ title: "Erase everything?", body: "All of your Haven data will be deleted from this browser, including your vault and library. Export a backup first if you might want it back.", confirmLabel: "Erase everything", danger: true }))) return;
              calendar.replaceAll({ events: [], tasks: [], projects: [], templates: [] });
              notes.replaceAll([], []);
              vault.restore(null);
              void useDecisions.getState().restore(null);
              library.replaceAll([]);
              meetings.replaceAll([]);
              useSubscriptions.setState({ subs: [], dismissed: [] });
              useReleases.setState({ genres: { movie: [], tv: [], music: [], game: [] }, follows: {} });
              useFeed.setState({ interests: [], editions: [], error: null });
              useFocus.setState({ active: null, breakUntil: null, review: null, sessions: [], quiet: null });
              useMeditation.setState({ sittings: [], reminder: undefined });
              useAnnotations.setState({ items: [] });
              usePodcasts.setState({ shows: [], listens: {}, queue: [] });
              useShelf.setState({ books: {} });
              useLearning.getState().replaceAll({ goals: [], resources: [] });
              clearFiles();
              finance.replaceAll({ accounts: DEFAULT_ACCOUNTS, categories: DEFAULT_CATEGORIES, transactions: [] });
              flash("All data erased.");
            }}
          >
            Erase
          </Button>
        </Row>
        </LockedSection>
      </Section>

      <AboutSection />

      {message && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-primary px-4 py-2.5 text-sm font-medium text-on-primary shadow-float md:bottom-8">
          {message}
        </div>
      )}
    </div>
  );
}

function AiSection() {
  const { provider, keys, models, set, setKey, setModel } = useAi();
  const own = provider !== "haven";
  // The service you last used with your own key, to come back to when the switch is turned on again.
  const [lastOwn, setLastOwn] = useState<OwnKeyProvider>(own ? provider : "anthropic");
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const current: OwnKeyProvider = own ? provider : lastOwn;
  const info = AI_PROVIDERS[current];
  const key = keys[current];
  const [params] = useSearchParams();
  const anchor = useRef<HTMLDivElement>(null);
  // "See Haven Plus" (when the allowance runs out) lands here.
  useEffect(() => {
    if (params.has("plan")) anchor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [params]);
  return (
    <div ref={anchor} className="scroll-mt-6">
      <Section title="AI and Haven Plus">
        <div className="flex gap-3 border-b border-line px-6 py-5 text-[13px] leading-relaxed text-muted">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-cal" />
          <p>
            Haven AI answers your questions in the assistant, writes meeting notes, explains what you read, sorts imported bank lines, writes the Morning brief, and
            more. Everything that works on this device is free; AI runs on Haven's server, so it comes with a monthly allowance — small on the free plan, large with
            Haven Plus.
          </p>
        </div>
        <PlanRows />
        <Row title="Use your own API key" hint="Advanced: your own Anthropic, OpenAI or Groq account instead of Haven AI. No monthly allowance; the service bills you directly.">
          <Switch
            checked={own}
            onChange={(on) => {
              set({ provider: on ? lastOwn : "haven" });
              setStatus(null);
            }}
            label={own ? "On" : "Off"}
          />
        </Row>
        {own && (
          <>
            <Row title="Service" hint={`Using ${info.assistant}, from ${info.label}`}>
              <Segmented<OwnKeyProvider>
                layoutId="ai-provider"
                value={current}
                onChange={(p) => {
                  set({ provider: p });
                  setLastOwn(p);
                  setStatus(null);
                }}
                options={OWN_KEY_PROVIDERS.map((p) => ({ value: p, label: AI_PROVIDERS[p].label }))}
              />
            </Row>
            <Row title={`${info.label} API key`} hint={key ? `Saved on this device${current === "anthropic" ? "" : " · also used for meeting transcription"}` : "Not set"}>
              <div className="flex gap-2">
                <div className="relative sm:w-72">
                  <Input
                    type={shown ? "text" : "password"}
                    value={key}
                    onChange={(e) => {
                      setKey(current, e.target.value);
                      setStatus(null);
                    }}
                    placeholder={info.keyHint}
                    autoComplete="off"
                    spellCheck={false}
                    className="pr-10 font-mono text-[13px]"
                  />
                  <button onClick={() => setShown(!shown)} aria-label={shown ? "Hide key" : "Show key"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-ink">
                    {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <Button
                  disabled={!key.trim() || testing}
                  onClick={async () => {
                    setTesting(true);
                    try {
                      await testConnection();
                      setStatus({ ok: true, text: "Connected" });
                    } catch (e) {
                      setStatus({ ok: false, text: explain(e) });
                    } finally {
                      setTesting(false);
                    }
                  }}
                >
                  {testing ? "Testing…" : "Test"}
                </Button>
              </div>
              {status ? (
                <div className={`mt-2 flex items-center gap-1.5 text-[13px] ${status.ok ? "text-pos" : "text-neg"}`}>
                  {status.ok && <Check className="size-3.5" />} {status.text}
                </div>
              ) : (
                !key && (
                  <a href={info.keyUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[13px] font-medium text-cal hover:underline">
                    Get a key
                  </a>
                )
              )}
            </Row>
            <Row title="Model" hint={info.models.find((m) => m.id === models[current])?.hint ?? "The first is the most capable"}>
              <Select
                value={models[current]}
                onChange={(e) => {
                  setModel(current, e.target.value);
                  setStatus(null);
                }}
                className="sm:w-80"
              >
                {info.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.hint}
                  </option>
                ))}
              </Select>
            </Row>
          </>
        )}
      </Section>
    </div>
  );
}

/** Your plan, this month's usage, and the way to Haven Plus (or to manage it). */
function PlanRows() {
  const signedIn = useAuth((s) => s.status === "signed-in");
  const { info, loading, error } = usePlan();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!cloudEnabled) return <Row title="Haven AI" hint="Needs a Haven account, which this copy of Haven isn't set up for. You can use your own API key below." children={null} />;
  if (!signedIn) return <Row title="Haven AI" hint="Sign in to your Haven account (above) to use it: a small monthly allowance is included for free." children={null} />;
  if (!info)
    return (
      <Row title="Haven AI" hint={error ?? "Loading your plan…"}>
        {!loading && (
          <Button size="sm" onClick={() => void refreshPlan()}>
            <RefreshCw className="size-4" /> Try again
          </Button>
        )}
      </Row>
    );
  const plus = info.plan === "plus";
  const { free, plus: big } = info.limits;
  const go = async (action: "checkout" | "portal") => {
    setBusy(true);
    setProblem(null);
    try {
      await openBilling(action);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Row
        title={plus ? "Haven Plus" : "Free plan"}
        hint={
          plus
            ? info.renewsAt
              ? `${info.ending ? "Ends" : "Renews"} on ${new Date(info.renewsAt).toLocaleDateString()}${info.status === "past_due" ? " · the last payment didn't go through" : ""}`
              : "Active"
            : `Haven Plus: about ${Math.round(big.aiUsd / free.aiUsd)}× more AI each month and ${Math.round(big.audioMinutes / 60)} hours of meeting transcription.`
        }
      >
        {plus ? (
          info.source === "paddle" && (
            <Button disabled={busy} onClick={() => void go("portal")}>
              Manage subscription
            </Button>
          )
        ) : info.billing.open ? (
          <Button variant="primary" disabled={busy} onClick={() => void go("checkout")}>
            <Sparkles className="size-4" /> Get Haven Plus{info.billing.price ? ` · ${info.billing.price}` : ""}
          </Button>
        ) : (
          <span className="text-[13px] text-muted">Haven Plus is coming soon</span>
        )}
      </Row>
      <div className="flex flex-col gap-3 border-b border-line px-6 py-5">
        <Meter label="AI this month" value={info.ai} />
        <Meter label="Meeting transcription" value={info.audio} note={`${plus ? big.audioMinutes : free.audioMinutes} minutes a month`} />
        <p className="text-[12px] text-faint">
          Starts again on {resetDay(info.resetsAt)}. When it's used up, everything else keeps working, and meetings are transcribed on this device.
        </p>
        {problem && <p className="text-[13px] text-neg">{problem}</p>}
      </div>
    </>
  );
}

function Meter({ label, value, note }: { label: string; value: number; note?: string }) {
  const pct = Math.min(100, Math.round(value * 100));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="tabular text-muted">
          {pct}% used{note ? ` · ${note}` : ""}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full rounded-full transition-all", pct >= 90 ? "bg-neg" : pct >= 70 ? "bg-amber-500" : "bg-cal")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function TranscriptionSection() {
  const { provider, set } = useStt();
  const keys = useAi((s) => s.keys);
  const setKey = useAi((s) => s.setKey);
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const info = STT_PROVIDERS.find((p) => p.id === provider)!;
  const ownKey = provider === "openai" || provider === "groq";
  const key = ownKey ? (keys[provider] ?? "") : "";
  const signedIn = useAuth((s) => s.status === "signed-in");
  return (
    <Section title="Meeting transcription">
      <div className="flex gap-3 border-b border-line px-6 py-5 text-[13px] leading-relaxed text-muted">
        <Mic className="mt-0.5 size-4 shrink-0 text-cal" />
        <p>
          Meetings are transcribed by a speech service, separate from the AI above. With Haven's, each sentence's audio goes to Haven's server as you record and comes
          back accurately transcribed, within your plan's monthly minutes; you can use your own OpenAI or Groq key instead. On this device, it's private and free, but
          rough until you use “Improve transcript”.
        </p>
      </div>
      <Row title="Service" hint={provider === "haven" && !signedIn ? "Sign in to use it — until then, meetings are transcribed on this device." : info.hint}>
        <Select
          value={provider}
          onChange={(e) => {
            set({ provider: e.target.value as SttProvider });
            setStatus(null);
          }}
          className="sm:w-72"
        >
          {STT_PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
      </Row>
      {ownKey && (
        <Row
          title="API key"
          hint={key ? "Saved on this device · the same key as in AI" : `Not set — until it is, meetings are transcribed on this device`}
        >
          <div className="flex gap-2">
            <div className="relative sm:w-72">
              <Input
                type={shown ? "text" : "password"}
                value={key}
                onChange={(e) => {
                  setKey(provider, e.target.value);
                  setStatus(null);
                }}
                placeholder={provider === "openai" ? "sk-…" : "gsk_…"}
                autoComplete="off"
                spellCheck={false}
                className="pr-10 font-mono text-[13px]"
              />
              <button onClick={() => setShown(!shown)} aria-label={shown ? "Hide key" : "Show key"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-faint hover:text-ink">
                {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <Button
              disabled={!key.trim() || testing}
              onClick={async () => {
                setTesting(true);
                try {
                  await testStt();
                  setStatus({ ok: true, text: "Connected" });
                } catch (e) {
                  setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
                } finally {
                  setTesting(false);
                }
              }}
            >
              {testing ? "Testing…" : "Test"}
            </Button>
          </div>
          {status ? (
            <div className={`mt-2 flex items-center gap-1.5 text-[13px] ${status.ok ? "text-pos" : "text-neg"}`}>
              {status.ok && <Check className="size-3.5" />} {status.text}
            </div>
          ) : (
            info.keyUrl &&
            !key && (
              <a href={info.keyUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[13px] font-medium text-cal hover:underline">
                Get a key
              </a>
            )
          )}
        </Row>
      )}
    </Section>
  );
}

function AccountSection() {
  const account = useAuth((s) => s.account);
  const sync = useSync();
  const [pw, setPw] = useState("");
  const [pwState, setPwState] = useState<{ ok: boolean; text: string } | null>(null);
  if (!account) return null;

  const status =
    sync.phase === "syncing"
      ? { icon: <RefreshCw className="size-4 animate-spin" />, text: "Syncing…", tone: "text-muted" }
      : sync.phase === "offline"
        ? { icon: <CloudOff className="size-4" />, text: "Offline — your changes will sync when you're back online", tone: "text-[#b7791f]" }
        : sync.phase === "error"
          ? { icon: <CloudOff className="size-4" />, text: `Couldn't sync${sync.message ? `: ${sync.message}` : ""}. Haven will keep trying.`, tone: "text-neg" }
          : { icon: <CloudCheck className="size-4" />, text: sync.lastSync ? `Everything is synced · ${formatDistanceToNowStrict(sync.lastSync, { addSuffix: true })}` : "Everything is synced", tone: "text-pos" };

  return (
    <Section title="Account">
      <div className="flex items-center gap-4 border-b border-line px-6 py-5">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7c6cff] to-[#1f9e85] font-serif text-2xl text-white">
          {(account.name || account.email).slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{account.name || "Signed in"}</div>
          <div className="truncate text-[13px] text-muted">{account.email}</div>
        </div>
      </div>
      <Row title="Sync" hint="Your data follows you to every device you sign in on">
        <div className="flex items-center gap-3">
          <span className={`flex items-center gap-1.5 text-[13px] ${status.tone}`}>
            {status.icon} {status.text}
          </span>
          <Button size="sm" onClick={() => void syncNow()} disabled={sync.phase === "syncing"}>
            Sync now
          </Button>
        </div>
      </Row>
      <Row title="Password">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await changePassword(pw);
              setPw("");
              setPwState({ ok: true, text: "Password changed" });
            } catch (err) {
              setPwState({ ok: false, text: err instanceof AuthProblem ? err.message : String(err) });
            }
          }}
        >
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (8+ characters)" autoComplete="new-password" className="sm:w-60" />
          <Button type="submit" disabled={pw.length < 8}>
            Change
          </Button>
        </form>
        {pwState && <div className={`mt-2 text-[13px] ${pwState.ok ? "text-pos" : "text-neg"}`}>{pwState.text}</div>}
      </Row>
      <Row title="Sign out" hint="Your data stays in your account; it's removed from this device until you sign in again">
        <Button
          onClick={async () => {
            if (!(await ask({ title: "Sign out?", body: "Haven saves any pending changes to your account, then removes your data from this device. Sign in again to get it back.", confirmLabel: "Sign out" })))
              return;
            await signOutAndClear(endSession);
          }}
        >
          <LogOut className="size-4" /> Sign out
        </Button>
      </Row>
      <DeleteAccountRow email={account.email} />
    </Section>
  );
}

/** Deleting the account for good: ends Haven Plus, then erases the account and everything in it, on the server and here. */
function DeleteAccountRow({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hint = "Erases your account and everything in it, from Haven's server and this device. Haven Plus ends at once. This can't be undone.";
  if (!open)
    return (
      <Row title="Delete account" hint={hint}>
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Trash2 className="size-4" /> Delete account…
        </Button>
      </Row>
    );
  return (
    <div className="flex flex-col gap-3 border-t border-line px-6 py-5">
      <div className="font-medium text-neg">Delete your account?</div>
      <ul className="list-disc pl-5 text-[13px] leading-relaxed text-muted">
        <li>Your calendar, finances, notes, vault, library, meetings and everything else in your account are erased, along with your book files.</li>
        <li>If you have Haven Plus, it ends now and you won't be charged again.</li>
        <li>Haven is also cleared from this device. Other devices lose access to the account; to clear them too, use Erase everything there.</li>
        <li>To keep a copy, download a backup first (Your data → Back up).</li>
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setProblem(null);
          try {
            // Typing the password again proves it's really you, not someone at an unlocked device.
            await signIn(email, password);
            const res = await callFunction("account", { json: { action: "delete" } });
            const out = (await res.json().catch(() => ({}))) as { deleted?: boolean; message?: string };
            if (!res.ok || !out.deleted) throw new Error(out.message ?? `Haven's server had a problem (${res.status}). Nothing was deleted.`);
            await signOutAndClear(() => endSession(true).catch(() => {}), { save: false });
          } catch (err) {
            setProblem(err instanceof AuthProblem ? "That password isn't right." : err instanceof Error ? err.message : String(err));
            setBusy(false);
          }
        }}
      >
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" aria-label="Your password" className="sm:w-60" autoFocus />
        <Button type="submit" variant="danger" disabled={!password || busy}>
          {busy ? "Deleting…" : "Delete my account"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => (setOpen(false), setPassword(""), setProblem(null))}>
          Cancel
        </Button>
      </form>
      {problem && <div className="text-[13px] text-neg">{problem}</div>}
    </div>
  );
}

const LEADS: { value: string; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "0", label: "When they start" },
  { value: "5", label: "5 minutes before" },
  { value: "10", label: "10 minutes before" },
  { value: "15", label: "15 minutes before" },
  { value: "30", label: "30 minutes before" },
  { value: "60", label: "1 hour before" },
];

function RemindersSection() {
  const prefs = useSettings((s) => s.reminders);
  const set = useSettings((s) => s.set);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    void notificationPermission().then(setPermission);
  }, []);
  const patch = (p: Partial<typeof prefs>) => set({ reminders: { ...prefs, ...p } });

  const where = inApp
    ? onAndroid
      ? "Scheduled on your phone, so they arrive even when Haven is closed."
      : "They arrive while Haven is open, including when it's closed to the tray."
    : "They arrive while Haven is open in this browser.";

  return (
    <Section title="Reminders">
      <Row
        title="Notifications"
        hint={
          permission === "denied"
            ? "Blocked. Allow notifications for Haven in your system or browser settings."
            : permission === "unsupported"
              ? "This browser can't show notifications."
              : where
        }
      >
        {permission === "granted" ? (
          <Button
            size="sm"
            onClick={async () => {
              await notify("Haven reminders are on", "This is what a reminder looks like.");
              setSent(true);
              setTimeout(() => setSent(false), 2500);
            }}
          >
            {sent ? <Check className="size-4" /> : <BellRing className="size-4" />} {sent ? "Sent" : "Send a test"}
          </Button>
        ) : permission === "default" ? (
          <Button size="sm" variant="primary" onClick={async () => setPermission(await askNotificationPermission())}>
            <BellRing className="size-4" /> Allow notifications
          </Button>
        ) : null}
      </Row>
      <Row title="Events" hint="Calendar events with a start time">
        <Select value={prefs.events === null ? "off" : String(prefs.events)} onChange={(e) => patch({ events: e.target.value === "off" ? null : Number(e.target.value) })} className="sm:w-52">
          {LEADS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </Select>
      </Row>
      <Row title="Planned tasks" hint="When the planner has scheduled a task to start">
        <Switch checked={prefs.tasks} onChange={(tasks) => patch({ tasks })} label={prefs.tasks ? "On" : "Off"} />
      </Row>
      <Row title="Bills" hint="At 9:00 on the day a bill is due">
        <Switch checked={prefs.bills} onChange={(bills) => patch({ bills })} label={prefs.bills ? "On" : "Off"} />
      </Row>
      <Row title="Subscriptions" hint="At 9:00 the day before a renewal or the end of a free trial">
        <Switch checked={prefs.subscriptions} onChange={(subscriptions) => patch({ subscriptions })} label={prefs.subscriptions ? "On" : "Off"} />
      </Row>
      <Row title="Releases" hint="At 9:00 on the day a movie, show, album or game you follow comes out">
        <Switch checked={prefs.releases !== false} onChange={(releases) => patch({ releases })} label={prefs.releases !== false ? "On" : "Off"} />
      </Row>
    </Section>
  );
}

/** Windows app: keep running in the tray once closed, and open when the computer starts. */
function DesktopSection() {
  const background = useSettings((s) => s.runInBackground !== false);
  const set = useSettings((s) => s.set);
  const [atStartup, setAtStartup] = useState<boolean | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    void startsWithComputer().then(setAtStartup);
  }, []);

  return (
    <Section title="Desktop app">
      <Row
        title="Keep running when closed"
        hint={background ? "Closing the window leaves Haven in the tray (near the clock), so reminders and focus timers keep going. Quit from the tray icon." : "Closing the window quits Haven; reminders stop until you open it again."}
      >
        <Switch checked={background} onChange={(runInBackground) => set({ runInBackground })} label={background ? "On" : "Off"} />
      </Row>
      <Row title="Open when the computer starts" hint={problem || "Haven starts quietly in the tray when you sign in to Windows."}>
        <Switch
          checked={!!atStartup}
          onChange={async (on) => {
            setProblem("");
            try {
              setAtStartup(await setStartsWithComputer(on));
            } catch (e) {
              setProblem(`Windows didn't accept the change: ${e instanceof Error ? e.message : String(e)}`);
            }
          }}
          label={atStartup ? "On" : "Off"}
        />
      </Row>
    </Section>
  );
}

function AboutSection() {
  const { phase, available, progress, message } = useUpdates();
  const status =
    phase === "checking"
      ? "Checking…"
      : phase === "current"
        ? "You have the latest version"
        : phase === "available" && available
          ? `Haven ${available.version} is available`
          : phase === "downloading"
            ? `Downloading… ${Math.round(progress * 100)}%`
            : phase === "error"
              ? `Couldn't check: ${message}`
              : inApp
                ? onAndroid
                  ? "Haven checks for new versions and lets you know"
                  : "Haven checks for new versions and installs them when you say so"
                : "Running in the browser — always the latest version";

  return (
    <Section title="About">
      <Row title={`Haven ${APP_VERSION === "dev" ? "(local build)" : APP_VERSION}`} hint={status}>
        {canUpdate ? (
          phase === "available" ? (
            <Button size="sm" variant="primary" onClick={() => void installUpdate()}>
              <Download className="size-4" /> {onAndroid ? "Download" : "Update now"}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void checkForUpdate()} disabled={phase === "checking" || phase === "downloading"}>
              <RefreshCw className={`size-4 ${phase === "checking" ? "animate-spin" : ""}`} /> Check for updates
            </Button>
          )
        ) : (
          <a href={RELEASES} target="_blank" rel="noreferrer" className="text-[13px] font-medium text-cal hover:underline">
            Download the apps
          </a>
        )}
      </Row>
      <Row title="Privacy and terms" hint="What Haven does with your data, and the terms for Haven and Haven Plus">
        <div className="flex gap-4 text-[13px] font-medium text-cal">
          <LegalLink to="privacy" className="hover:underline">
            Privacy policy
          </LegalLink>
          <LegalLink to="terms" className="hover:underline">
            Terms of service
          </LegalLink>
        </div>
      </Row>
    </Section>
  );
}

/** Each theme as a small picture of itself: its background, a card, text and its accent. */
function ThemePicker({ value, onChange }: { value: Theme; onChange: (t: Theme) => void }) {
  const preview = (t: (typeof THEMES)[number]) => (
    <div className="flex h-16 flex-col gap-1.5 rounded-xl p-2" style={{ background: t.canvas }}>
      <div className="flex flex-1 flex-col justify-center gap-1 rounded-lg px-2" style={{ background: t.surface, border: `1px solid ${t.line}` }}>
        <div className="h-1.5 w-3/5 rounded-full" style={{ background: t.ink, opacity: 0.85 }} />
        <div className="h-1.5 w-2/5 rounded-full" style={{ background: t.ink, opacity: 0.35 }} />
      </div>
      <div className="flex items-center gap-1">
        <span className="h-1.5 w-6 rounded-full" style={{ background: t.accent }} />
        <span className="h-1.5 w-3 rounded-full" style={{ background: t.ink, opacity: 0.2 }} />
      </div>
    </div>
  );
  const light = THEMES.find((t) => t.id === "light")!;
  const dark = THEMES.find((t) => t.id === "dark")!;
  const card = (id: Theme, label: string, art: ReactNode, icon?: ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => onChange(id)}
      aria-pressed={value === id}
      className={cn("flex flex-col gap-2 rounded-2xl border p-2 text-left transition-colors", value === id ? "border-transparent ring-2 ring-cal" : "border-line hover:border-line-strong")}
    >
      {art}
      <span className="flex items-center gap-1.5 px-1 pb-0.5 text-[13px] font-medium">
        {icon}
        {label}
        {value === id && <Check className="ml-auto size-3.5 text-cal" />}
      </span>
    </button>
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {card(
        "system",
        "Auto",
        <div className="grid h-16 grid-cols-2 overflow-hidden rounded-xl">
          <div>{preview(light)}</div>
          <div>{preview(dark)}</div>
        </div>,
        <Monitor className="size-3.5 text-muted" />,
      )}
      {THEMES.map((t) => card(t.id, t.label, preview(t), t.dark ? <Moon className="size-3.5 text-muted" /> : <Sun className="size-3.5 text-muted" />))}
    </div>
  );
}
