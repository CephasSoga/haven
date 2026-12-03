import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, Copy, NotebookPen, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { AiStopped, askJson, explain, tokenBudget, useAiReady, useAiSetup, useAssistant } from "@/lib/ai";
import { cn } from "@/lib/utils";
import { copyText } from "@/modules/meetings/agent";
import { groupFor, useNotes } from "@/modules/notes/store";
import { excerptAround, type Selection } from "./annotations";
import type { Book } from "./store";

/*
 * Asking the assistant about what you're reading: a passage you selected, or the page you're on.
 * It gets the book's title, the passage and the text around it, and answers in Markdown (with
 * maths). Follow-up questions keep the thread; an answer can be kept in Notes, in the book's group.
 */

type Theme = { bg: string; fg: string };
type Turn = { id: number; q: string; a?: string; error?: string };

/** The renderer (Markdown, maths) loads the first time an answer needs it. */
let renderer: Promise<typeof import("@/modules/notes/markdown")> | null = null;
const loadRenderer = () => (renderer ??= import("@/modules/notes/markdown"));

const ABOUT_PASSAGE = [
  { label: "Explain", q: "Explain this passage." },
  { label: "In simpler words", q: "Say this in simpler words." },
  { label: "Summarise", q: "Summarise this in a few lines." },
  { label: "Key terms", q: "Define the key terms, names and references in this passage." },
  { label: "An example", q: "Give a concrete example that makes this clearer." },
  { label: "Translate…", prefill: "Translate this into " },
];
const ABOUT_PAGE = [
  { label: "Summarise this page", q: "Summarise this page in a few lines." },
  { label: "Explain it", q: "Explain what this page is saying, simply." },
  { label: "Key terms", q: "Define the key terms, names and references on this page." },
  { label: "Questions to think about", q: "Give me three questions to think about after reading this page." },
];

const SYSTEM = (book: Book) => `You are a reading companion inside Haven's book reader. The person is reading "${book.title}"${book.author ? ` by ${book.author}` : ""}. They selected a passage, or are on a page, and ask you about it.

- Answer about what they're reading. Use the surrounding text for context. Knowledge from outside the book (background, definitions, history, the author) is welcome; never make up what the book says.
- Reply in the language of the person's question. The quick questions (Explain, Summarise…) come in English: answer those in the language of the book's text.
- Be clear and concise: a short paragraph or a few bullet points, unless they ask for more. No preamble.
- Write Markdown. For maths, use LaTeX between $…$ (inline) or $$…$$ (on its own line).`;

/** How much of the book goes with each question: less on a small per-minute allowance (Groq's free plan). */
const limits = () =>
  tokenBudget() < 20000 ? { passage: 2500, around: 1500, turns: 3, answer: 1200 } : { passage: 15000, around: 6000, turns: 8, answer: 3000 };

const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function AskPanel({ book, about, open, theme, onClose }: { book: Book; about: Selection | null; open: boolean; theme: Theme; onClose: () => void }) {
  const assistant = useAssistant();
  const ready = useAiReady();
  const setup = useAiSetup();
  const navigate = useNavigate();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [wholePassage, setWholePassage] = useState(false);
  const stopper = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Something new to ask about: a fresh thread.
  useEffect(() => {
    stopper.current?.abort();
    setTurns([]);
    setInput("");
    setWholePassage(false);
  }, [about]);
  useEffect(() => () => stopper.current?.abort(), []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const passage = about?.text ?? "";
  const quick = passage ? ABOUT_PASSAGE : ABOUT_PAGE;

  const ask = async (question: string, retryOf?: Turn) => {
    const q = question.trim();
    if (!q || busy || !about) return;
    const id = retryOf?.id ?? Date.now();
    const earlier = turns.filter((t) => t.id !== id && t.a);
    setTurns((all) => (retryOf ? all.map((t) => (t.id === id ? { id, q } : t)) : [...all, { id, q }]));
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    stopper.current = controller;
    const size = limits();
    const around = about.around ? excerptAround(about.around, passage, size.around) : "";
    const user = [
      `Where: ${about.where}`,
      around && `${passage ? "Text around the passage" : "The page"}:\n"""\n${around}\n"""`,
      passage && `Selected passage:\n"""\n${short(passage, size.passage)}\n"""`,
      earlier.length && `Earlier in this conversation:\n${earlier.slice(-size.turns).map((t) => `Person: ${t.q}\nYou: ${t.a}`).join("\n\n")}`,
      `Question: ${q}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    try {
      const { answer } = await askJson<{ answer: string }>({
        name: "reading_answer",
        system: SYSTEM(book),
        user,
        schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false },
        effort: "low",
        maxTokens: size.answer,
        minAnswer: 400,
        timeoutMs: 90_000,
        signal: controller.signal,
      });
      setTurns((all) => all.map((t) => (t.id === id ? { ...t, a: answer.trim() || "(No answer.)" } : t)));
    } catch (e) {
      const stopped = e instanceof AiStopped || controller.signal.aborted;
      setTurns((all) => (stopped ? all.filter((t) => t.id !== id) : all.map((t) => (t.id === id ? { ...t, error: explain(e) } : t))));
      if (stopped && !retryOf) setInput(q);
    } finally {
      if (stopper.current === controller) stopper.current = null;
      setBusy(false);
    }
  };

  // The answers take the reader's paper colours, not the app's theme.
  const ink: CSSProperties = {
    ["--ink" as string]: theme.fg,
    ["--muted" as string]: `${theme.fg}b3`,
    ["--sunken" as string]: `${theme.fg}0f`,
    ["--line" as string]: `${theme.fg}24`,
    ["--line-strong" as string]: `${theme.fg}40`,
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 24, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-y-0 right-0 z-40 flex w-full max-w-md flex-col shadow-float"
          style={{ background: theme.bg, color: theme.fg, borderLeft: `1px solid ${theme.fg}1f`, ...ink }}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${theme.fg}14` }}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium">
                <Sparkles className="size-4" /> Ask {assistant}
              </div>
              <div className="truncate text-[12px] opacity-60">{about ? `${passage ? "About a passage" : "About this page"} · ${about.where}` : "Select a passage to ask about it"}</div>
            </div>
            <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 opacity-70 hover:opacity-100">
              <X className="size-5" />
            </button>
          </div>

          <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-4">
            {passage && (
              <button
                onClick={() => setWholePassage((w) => !w)}
                title={wholePassage ? "Show less" : "Show the whole passage"}
                className="mb-4 block w-full rounded-xl border-l-[3px] px-3 py-2 text-left font-serif text-[15px] leading-snug"
                style={{ borderColor: `${theme.fg}40`, background: `${theme.fg}08` }}
              >
                <span className={cn(!wholePassage && "line-clamp-4")}>“{passage}”</span>
              </button>
            )}

            {!ready ? (
              <div className="rounded-2xl p-4 text-[14px]" style={{ background: `${theme.fg}0a` }}>
                <p className="mb-3 opacity-80">
                  {setup.short === "Needs you to sign in"
                    ? "Asking about what you read uses Haven AI, included with your Haven account. Sign in in Settings to use it."
                    : "You chose to use your own AI service: add its API key in Settings."}
                </p>
                <button onClick={() => navigate("/settings")} className="rounded-xl px-3 py-1.5 text-[13px] font-medium" style={{ background: theme.fg, color: theme.bg }}>
                  Open Settings
                </button>
              </div>
            ) : !turns.length ? (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] opacity-60">{passage ? "Ask anything about this passage, or start with:" : "Ask anything about this page, or start with:"}</p>
                <div className="flex flex-wrap gap-1.5">
                  {quick.map((x) => (
                    <button
                      key={x.label}
                      onClick={() => ("prefill" in x && x.prefill ? (setInput(x.prefill), box.current?.focus()) : void ask(x.q!))}
                      className="rounded-full px-3 py-1.5 text-[13px] font-medium transition-opacity hover:opacity-80"
                      style={{ background: `${theme.fg}0f` }}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {turns.map((t) => (
                  <div key={t.id} className="flex flex-col gap-2">
                    <div className="self-end rounded-2xl rounded-br-md px-3 py-2 text-[14px]" style={{ background: `${theme.fg}12` }}>
                      {t.q}
                    </div>
                    {t.a ? (
                      <>
                        <Answer text={t.a} />
                        <AnswerActions book={book} about={about!} turn={t} theme={theme} />
                      </>
                    ) : t.error ? (
                      <div className="flex flex-col items-start gap-2 text-[14px]">
                        <p className="text-neg">{t.error}</p>
                        <button onClick={() => void ask(t.q, t)} disabled={busy} className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium disabled:opacity-40" style={{ background: `${theme.fg}0f` }}>
                          <RotateCcw className="size-3.5" /> Try again
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-[14px] opacity-60">
                        <span className="size-2 animate-pulse rounded-full" style={{ background: theme.fg }} />
                        {assistant} is reading…
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {ready && about && (
            <form
              className="flex items-end gap-2 p-3"
              style={{ borderTop: `1px solid ${theme.fg}14` }}
              onSubmit={(e) => {
                e.preventDefault();
                void ask(input);
              }}
            >
              <textarea
                ref={box}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                rows={1}
                placeholder={turns.length ? "Ask a follow-up…" : passage ? "Ask about this passage…" : "Ask about this page…"}
                aria-label="Your question"
                className="max-h-32 min-h-10 flex-1 resize-none rounded-xl px-3 py-2.5 text-[14px] leading-snug outline-none [field-sizing:content] placeholder:opacity-50"
                style={{ background: `${theme.fg}0a`, color: theme.fg, border: `1px solid ${theme.fg}1f` }}
              />
              {busy ? (
                <button type="button" onClick={() => stopper.current?.abort()} aria-label="Stop" title="Stop" className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: theme.fg, color: theme.bg }}>
                  <Square className="size-3.5 fill-current" />
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} aria-label="Ask" title="Ask (Enter)" className="flex size-10 shrink-0 items-center justify-center rounded-xl disabled:opacity-30" style={{ background: theme.fg, color: theme.bg }}>
                  <ArrowUp className="size-4" />
                </button>
              )}
            </form>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

/** An answer, in Markdown with maths; plain text until the renderer has loaded. */
function Answer({ text }: { text: string }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void loadRenderer()
      .then((m) => alive && setHtml(m.renderMarkdown(text)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [text]);
  return html === null ? <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{text}</div> : <div className="md-body text-[15px] leading-relaxed" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Copy an answer, or keep it in Notes (in the book's group, with the passage and where it's from). */
function AnswerActions({ book, about, turn, theme }: { book: Book; about: Selection; turn: Turn; theme: Theme }) {
  const [copied, setCopied] = useState(false);
  const [noteId, setNoteId] = useState<string | null>(null);
  const navigate = useNavigate();
  const save = () => {
    const groupId = groupFor({ kind: "book", id: book.id }, book.title);
    const cite = `— ${book.title}${book.author ? `, ${book.author}` : ""} · ${about.where}`;
    const quote = about.text ? `> ${about.text}\n\n` : "";
    const id = useNotes.getState().create({ title: short(turn.q, 62), body: `${quote}**${turn.q}**\n\n${turn.a}\n\n${cite}`, markdown: true, color: "violet", groupId });
    setNoteId(id);
  };
  const button = "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium opacity-70 transition-opacity hover:opacity-100";
  return (
    <div className="flex items-center gap-1">
      <button
        className={button}
        onClick={async () => {
          await copyText(turn.a ?? "");
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
      </button>
      {noteId ? (
        <button className={button} onClick={() => navigate(`/notes?id=${noteId}`)} style={{ background: `${theme.fg}0d` }}>
          <Check className="size-3.5" /> In Notes
        </button>
      ) : (
        <button className={button} onClick={save} title="Keep this answer in Notes, in this book's group">
          <NotebookPen className="size-3.5" /> Save to Notes
        </button>
      )}
    </div>
  );
}
