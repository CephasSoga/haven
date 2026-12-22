import { motion } from "motion/react";
import { ArrowRight, Check, Download, Globe, Lock, MonitorDown, RefreshCw, ShieldCheck, Smartphone, Sparkles, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { DOWNLOADS, visitorPlatform } from "@/lib/downloads";
import { LegalLink } from "@/components/LegalLinks";
import { GROUPS, MODULES } from "@/modules/registry";

/**
 * The first thing a new visitor to the web app sees: what Haven is, what's in it, what it costs, and where to get
 * it. "Get started" leads to creating an account, "Sign in" to signing in.
 */

const BLURBS: Record<string, string> = {
  assistant: "Ask about your day, or say what to change: it proposes, you approve.",
  calendar: "Events, and a planner that fits your tasks into the free time around them.",
  projects: "Goals split into stages and tasks, scheduled toward a deadline.",
  focus: "Focus sessions with breaks, ambient sound and piano, and guided meditation.",
  meetings: "Record, transcribe, and get the notes and action items.",
  notes: "Notes with Markdown and maths, pinned, grouped and searchable.",
  paint: "Sketch and annotate on as many pages as you need.",
  finances: "Accounts, budgets, bills, and imports from your bank's statements.",
  subscriptions: "What each subscription costs you, and a reminder before it renews.",
  feed: "A morning edition of the topics you follow.",
  library: "Read PDFs and ebooks, highlight, take notes, or listen aloud.",
  podcasts: "Follow your shows and pick up where you stopped.",
  audiobooks: "Your audiobooks in one place, with your place kept.",
  learning: "Find free courses and talks, set goals, and make time to study.",
  releases: "New films, series, albums and games from what you follow.",
  decisions: "Think hard choices through, one branch at a time.",
  vault: "Passwords and secrets, encrypted with your master password.",
};

const PRICE = import.meta.env.VITE_PLUS_PRICE_LABEL as string | undefined;

const rise = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.06 * i, ease: [0.22, 1, 0.36, 1] as const } });

export function HomeScreen({ onStart }: { onStart: (mode: "signup" | "signin") => void }) {
  const platform = visitorPlatform();
  return (
    <div className="grain relative min-h-dvh overflow-x-hidden bg-canvas text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5" aria-label="Haven">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8 rounded-lg" />
            <span className="font-serif text-2xl">Haven</span>
          </a>
          <nav className="ml-6 hidden items-center gap-6 text-[14px] text-muted md:flex">
            <a href="#everything" className="hover:text-ink">
              What's inside
            </a>
            <a href="#ai" className="hover:text-ink">
              AI
            </a>
            <a href="#pricing" className="hover:text-ink">
              Pricing
            </a>
            <a href="#download" className="hover:text-ink">
              Download
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <button onClick={() => onStart("signin")} className="rounded-xl px-3 py-2 text-[14px] font-medium text-muted hover:bg-sunken hover:text-ink">
              Sign in
            </button>
            <button onClick={() => onStart("signup")} className="rounded-xl bg-primary px-3.5 py-2 text-[14px] font-medium text-on-primary shadow-soft hover:opacity-90">
              Get started
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 md:pt-20 lg:grid-cols-[1fr_1.05fr] lg:gap-10">
          <div>
            <motion.span {...rise(0)} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[13px] font-medium text-muted shadow-soft">
              <Sparkles className="size-3.5 text-cal" /> All-in-one personal life manager
            </motion.span>
            <motion.h1 {...rise(1)} className="mt-5 font-serif text-[44px] leading-[1.04] sm:text-[60px] lg:text-[68px]">
              Your whole life, in one calm place.
            </motion.h1>
            <motion.p {...rise(2)} className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
              Your calendar, money, notes, books, projects and focus time, together in one app instead of a dozen. Haven plans your days around what matters, keeps an
              eye on your spending, and remembers the rest.
            </motion.p>
            <motion.div {...rise(3)} className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => onStart("signup")} className="inline-flex h-12 items-center gap-2 rounded-2xl bg-primary px-5 text-[15px] font-medium text-on-primary shadow-card hover:opacity-90">
                Get started free <ArrowRight className="size-4" />
              </button>
              {platform === "android" ? (
                <DownloadLink href={DOWNLOADS.android} icon={Smartphone} label="Get the Android app" />
              ) : (
                <DownloadLink href={DOWNLOADS.windows} icon={MonitorDown} label="Download for Windows" />
              )}
            </motion.div>
            <motion.p {...rise(4)} className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
              {["Free to use", "Works offline", "Windows, Android and the web"].map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-pos" /> {t}
                </span>
              ))}
            </motion.p>
          </div>
          <motion.div {...rise(2)}>
            <Preview />
          </motion.div>
        </section>

        {/* Everything inside */}
        <section id="everything" className="scroll-mt-20 border-t border-line bg-surface/40">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading eyebrow="What's inside" title="Everything you'd otherwise juggle" body="Seventeen tools that know about each other: your planner sees your bills, your notes hold your book quotes, your assistant knows your week." />
            <div className="mt-12 flex flex-col gap-10">
              {[{ id: "top", name: "Everyday" }, ...GROUPS].map((g) => {
                const mods = MODULES.filter((m) => (g.id === "top" ? !m.group : m.group === g.id));
                if (!mods.length) return null;
                return (
                  <div key={g.id}>
                    <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-faint">{g.name}</div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {mods.map((m) => (
                        <div key={m.id} className="flex gap-3.5 rounded-2xl border border-line bg-surface p-4 shadow-soft">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${m.accent} 14%, transparent)`, color: m.accent }}>
                            <m.icon className="size-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium">{m.name}</div>
                            <div className="mt-0.5 text-[13px] leading-snug text-muted">{BLURBS[m.id] ?? ""}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* AI */}
        <section id="ai" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <div>
              <Heading
                eyebrow="Haven AI"
                title="An assistant that knows your week"
                body="Ask what's coming up, or tell it “lunch with Sam on Friday” and it adds it once you approve. It turns meetings into notes and to-dos, explains the page you're reading, and sorts your bank lines."
                left
              />
              <ul className="mt-6 flex flex-col gap-2.5 text-[15px]">
                {["Plans whole projects into scheduled tasks", "Meeting notes and action items, in your language", "Ask about any passage in your books", "A short summary of your morning news"].map((t) => (
                  <li key={t} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-pos" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <ChatPreview />
          </div>
        </section>

        {/* Privacy */}
        <section className="border-y border-line bg-surface/40">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {[
              { icon: ShieldCheck, title: "A vault only you can open", body: "Encrypted with your master password before it leaves your device." },
              { icon: Lock, title: "Lock what's personal", body: "Put Finances, your calendar or notes behind a PIN or password." },
              { icon: WifiOff, title: "Works offline", body: "Everything opens without a connection, and catches up when you're back." },
              { icon: RefreshCw, title: "On all your devices", body: "Sign in once: your computer, phone and the web stay in step." },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl p-2">
                <f.icon className="size-5 text-cal" />
                <div className="mt-3 font-medium">{f.title}</div>
                <p className="mt-1 text-[14px] leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading eyebrow="Pricing" title="Free for everything you do yourself" body="Every tool in Haven is free. Haven Plus is for people who lean on AI: it gives you far more of it each month." />
            <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
              <Plan
                name="Free"
                price="$0"
                points={["All seventeen tools", "Sync across your devices", "Works offline", "A taste of Haven AI each month", "Meeting transcription on your device"]}
                cta={<PlanButton onClick={() => onStart("signup")}>Get started</PlanButton>}
              />
              <Plan
                name="Haven Plus"
                price={PRICE ?? "Soon"}
                highlight
                points={["Everything in Free", "About 17× more Haven AI every month", "20 hours of accurate meeting transcription a month", "The assistant, meeting notes, reader questions, Morning summaries", "Support Haven's development"]}
                cta={
                  <PlanButton primary onClick={() => onStart("signup")}>
                    Start free, upgrade anytime
                  </PlanButton>
                }
              />
            </div>
            <p className="mt-6 text-center text-[13px] text-muted">
              Haven Plus renews monthly until you cancel, which you can do anytime. Full refund within 14 days of your first payment:{" "}
              <LegalLink to="refunds" className="underline underline-offset-2 hover:text-ink">
                refund policy
              </LegalLink>
              .
            </p>
          </div>
        </section>

        {/* Download */}
        <section id="download" className="scroll-mt-20 border-t border-line bg-surface/40">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading eyebrow="Download" title="Haven, wherever you are" body="One account on all of them. Your data follows you." />
            <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-3">
              <Get icon={MonitorDown} name="Windows" body="Windows 10 and 11. Updates itself." first={platform === "windows"}>
                <DownloadLink href={DOWNLOADS.windows} icon={Download} label="Download for Windows" wide primary={platform === "windows"} />
              </Get>
              <Get icon={Smartphone} name="Android" body="Any Android phone or tablet." first={platform === "android"}>
                <DownloadLink href={DOWNLOADS.android} icon={Download} label="Download the app" wide primary={platform === "android"} />
              </Get>
              <Get icon={Globe} name="Web" body="Right here, in any modern browser." first={platform === "other"}>
                <PlanButton primary={platform === "other"} onClick={() => onStart("signup")}>
                  Use Haven in your browser
                </PlanButton>
              </Get>
            </div>
            <p className="mt-6 text-center text-[13px] text-faint">
              On Windows, if SmartScreen says it “protected your PC”, choose More info → Run anyway. On Android, allow installing from your browser when asked.{" "}
              <a href={DOWNLOADS.releases} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
                All versions
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-[13px] text-faint sm:px-6">
          <span className="flex items-center gap-2">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-5 rounded-md" /> Haven
          </span>
          <span>Your all-in-one personal life manager.</span>
          <LegalLink to="privacy" className="ml-auto hover:text-ink">
            Privacy
          </LegalLink>
          <LegalLink to="terms" className="hover:text-ink">
            Terms
          </LegalLink>
          <LegalLink to="refunds" className="hover:text-ink">
            Refunds
          </LegalLink>
          <a href="mailto:support@use-haven.app" className="hover:text-ink">
            Support
          </a>
          <button onClick={() => onStart("signin")} className="hover:text-ink">
            Sign in
          </button>
        </div>
      </footer>
    </div>
  );
}

function Heading({ eyebrow, title, body, left = false }: { eyebrow: string; title: string; body: string; left?: boolean }) {
  return (
    <div className={cn("max-w-2xl", !left && "mx-auto text-center")}>
      <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-cal">{eyebrow}</div>
      <h2 className="mt-3 font-serif text-[38px] leading-[1.1] sm:text-[46px]">{title}</h2>
      <p className="mt-4 text-[16px] leading-relaxed text-muted">{body}</p>
    </div>
  );
}

function DownloadLink({ href, icon: Icon, label, wide = false, primary = false }: { href: string; icon: typeof Download; label: string; wide?: boolean; primary?: boolean }) {
  return (
    <a
      href={href}
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-medium shadow-soft transition-colors",
        primary ? "bg-primary text-on-primary hover:opacity-90" : "border border-line bg-surface text-ink hover:border-line-strong hover:bg-raised",
        wide && "w-full",
      )}
    >
      <Icon className="size-4" /> {label}
    </a>
  );
}

function PlanButton({ children, onClick, primary = false }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-medium shadow-soft transition-colors",
        primary ? "bg-primary text-on-primary hover:opacity-90" : "border border-line bg-surface text-ink hover:border-line-strong hover:bg-raised",
      )}
    >
      {children}
    </button>
  );
}

function Plan({ name, price, points, cta, highlight = false }: { name: string; price: string; points: string[]; cta: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={cn("flex flex-col rounded-3xl border bg-surface p-6 shadow-card", highlight ? "border-cal/50 ring-1 ring-cal/30" : "border-line")}>
      <div className="flex items-center gap-2 font-medium">
        {highlight && <Sparkles className="size-4 text-cal" />} {name}
      </div>
      <div className="mt-2 font-serif text-[40px] leading-none">{price}</div>
      <ul className="mb-6 mt-6 flex flex-1 flex-col gap-2.5 text-[14px]">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2.5">
            <Check className="mt-0.5 size-4 shrink-0 text-pos" /> {p}
          </li>
        ))}
      </ul>
      {cta}
    </div>
  );
}

function Get({ icon: Icon, name, body, first, children }: { icon: typeof Download; name: string; body: string; first: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col rounded-3xl border bg-surface p-6 shadow-card", first ? "border-cal/50" : "border-line")}>
      <Icon className="size-6 text-cal" />
      <div className="mt-4 font-medium">{name}</div>
      <p className="mb-6 mt-1 flex-1 text-[14px] text-muted">{body}</p>
      {children}
    </div>
  );
}

/* ---------- Pictures of the app, drawn with the app's own colours ---------- */

/** A Today page in miniature: the day's plan, the month's money, the book you're reading. */
function Preview() {
  return (
    <div className="relative">
      <div className="absolute -inset-6 -z-10 rounded-[40px] opacity-60 blur-2xl" style={{ background: "linear-gradient(150deg, #6a4c93 0%, #7c6cff 40%, #1f9e85 100%)" }} />
      <div className="overflow-hidden rounded-[28px] border border-line bg-canvas shadow-float">
        <div className="flex items-center gap-1.5 border-b border-line bg-surface px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-line-strong" />
          <span className="size-2.5 rounded-full bg-line-strong" />
          <span className="size-2.5 rounded-full bg-line-strong" />
        </div>
        <div className="grid grid-cols-[auto_1fr]">
          <div className="hidden flex-col gap-2 border-r border-line p-3 sm:flex">
            {MODULES.slice(0, 8).map((m) => (
              <span key={m.id} className="flex size-8 items-center justify-center rounded-lg" style={{ color: m.accent }}>
                <m.icon className="size-4" />
              </span>
            ))}
          </div>
          <div className="flex flex-col gap-3 p-4 sm:p-5">
            <div>
              <div className="text-[12px] text-muted">Tuesday 8 December</div>
              <div className="font-serif text-[28px] leading-tight">Good morning, Ada</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
              <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-soft">
                <div className="mb-2 flex items-center gap-2 text-[13px] font-medium">
                  <span className="size-2 rounded-full bg-cal" /> Today
                </div>
                {[
                  { t: "09:00", n: "Design review", c: "var(--cal)" },
                  { t: "10:30", n: "Write chapter 2", c: "#4f6bed", task: true },
                  { t: "13:00", n: "Lunch with Sam", c: "var(--cal)" },
                  { t: "15:00", n: "Pay the electricity bill", c: "var(--fin)", task: true },
                ].map((r) => (
                  <div key={r.n} className="flex items-center gap-2.5 py-1.5 text-[13px]">
                    <span className="w-10 shrink-0 tabular text-muted">{r.t}</span>
                    <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: r.c }} />
                    <span className={cn("truncate", r.task && "text-muted")}>{r.n}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3">
                <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-soft">
                  <div className="text-[12px] text-muted">Spent in December</div>
                  <div className="mt-0.5 font-serif text-[26px] leading-none">€842</div>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                    <div className="h-full w-[53%] rounded-full bg-fin" />
                  </div>
                  <div className="mt-1.5 text-[11px] text-faint">of a €1,600 budget</div>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-soft">
                  <div className="text-[12px] text-muted">Reading</div>
                  <div className="mt-0.5 truncate text-[14px] font-medium">The Shape of Tides</div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
                    <div className="h-full w-[64%] rounded-full" style={{ background: "#3b82f6" }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A short exchange with the assistant, with a change waiting for approval. */
function ChatPreview() {
  return (
    <div className="rounded-[28px] border border-line bg-surface p-5 shadow-card">
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-sunken px-4 py-2.5 text-[14px]">Move my dentist appointment to Thursday and remind me to buy flowers for Mum</div>
      <div className="mt-4 max-w-[90%] text-[14px] leading-relaxed">Done, once you approve: the dentist moves to Thursday at 14:00, and buying flowers goes on Saturday morning, before you see her.</div>
      <div className="mt-3 flex flex-col gap-2">
        {[
          { v: "Move event", t: "Dentist → Thursday 14:00" },
          { v: "New task", t: "Buy flowers for Mum · 20 min" },
        ].map((p) => (
          <div key={p.t} className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-[13px]">
            <span className="rounded-md bg-cal/12 px-1.5 py-0.5 text-[11px] font-medium text-cal">{p.v}</span>
            <span className="min-w-0 flex-1 truncate">{p.t}</span>
            <span className="flex size-6 items-center justify-center rounded-full bg-pos/15 text-pos">
              <Check className="size-3.5" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
