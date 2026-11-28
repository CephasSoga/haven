import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Bold, Code, Columns2, Eye, Heading2, Italic, Link2, List, ListChecks, ListOrdered, Pencil, Quote, Sigma, SquareSigma, Table } from "lucide-react";
import { cn } from "@/lib/utils";

type View = "write" | "preview" | "split";

const KEY = "haven:note-md-view";
const remembered = (): View => {
  try {
    const v = localStorage.getItem(KEY) as View | null;
    if (v === "write" || v === "preview" || v === "split") return v;
  } catch {
    /* only a convenience */
  }
  return typeof window !== "undefined" && window.innerWidth >= 1280 ? "split" : "write";
};

/** The renderer (Markdown, maths) loads the first time a note needs it. */
let renderer: Promise<typeof import("./markdown")> | null = null;
const loadRenderer = () => (renderer ??= import("./markdown"));

/** A note written in Markdown with LaTeX maths: write, preview, or both side by side. */
export function MarkdownNote({ value, onChange, textarea }: { value: string; onChange: (body: string) => void; textarea: RefObject<HTMLTextAreaElement | null> }) {
  const [view, setView] = useState<View>(remembered);
  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* only a convenience */
    }
    if (v !== "preview") requestAnimationFrame(() => textarea.current?.focus());
  };

  // Grow with the content so the page scrolls, not the box.
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, view, textarea]);

  /** Wraps the selection (or inserts at the cursor), then puts the cursor where you'd type next. */
  const insert = (before: string, after = "", placeholder = "") => {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const chosen = value.slice(a, b) || placeholder;
    const next = value.slice(0, a) + before + chosen + after + value.slice(b);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + chosen.length);
    });
  };
  /** Puts something at the start of each selected line (lists, headings, quotes). */
  const prefix = (mark: string | ((i: number) => string)) => {
    const el = textarea.current;
    if (!el) return;
    const start = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const end = value.indexOf("\n", el.selectionEnd);
    const stop = end < 0 ? value.length : end;
    const lines = value.slice(start, stop).split("\n").map((l, i) => (typeof mark === "string" ? mark : mark(i)) + l);
    const block = lines.join("\n");
    onChange(value.slice(0, start) + block + value.slice(stop));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + block.length, start + block.length);
    });
  };
  const onBlock = (text: string) => {
    const el = textarea.current;
    const at = el?.selectionStart ?? value.length;
    const needsBreak = at > 0 && value[at - 1] !== "\n" ? "\n" : "";
    insert(`${needsBreak}${text}`);
  };

  const tools: { label: string; icon: typeof Bold; run: () => void }[] = [
    { label: "Heading", icon: Heading2, run: () => prefix("## ") },
    { label: "Bold", icon: Bold, run: () => insert("**", "**", "bold") },
    { label: "Italic", icon: Italic, run: () => insert("*", "*", "italic") },
    { label: "Bulleted list", icon: List, run: () => prefix("- ") },
    { label: "Numbered list", icon: ListOrdered, run: () => prefix((i) => `${i + 1}. `) },
    { label: "Checklist", icon: ListChecks, run: () => prefix("- [ ] ") },
    { label: "Quote", icon: Quote, run: () => prefix("> ") },
    { label: "Code", icon: Code, run: () => insert("`", "`", "code") },
    { label: "Link", icon: Link2, run: () => insert("[", "](https://)", "text") },
    { label: "Table", icon: Table, run: () => onBlock("| Column | Column |\n| --- | --- |\n| | |\n") },
    { label: "Maths in the line: $x^2$", icon: Sigma, run: () => insert("$", "$", "x^2") },
    { label: "Maths on its own line: $$…$$", icon: SquareSigma, run: () => onBlock("$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n") },
  ];

  const editor = (
    <textarea
      ref={textarea}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === "b") (e.preventDefault(), insert("**", "**", "bold"));
        if (mod && e.key.toLowerCase() === "i") (e.preventDefault(), insert("*", "*", "italic"));
      }}
      placeholder={"Write in Markdown: # headings, **bold**, - lists, - [ ] checklists…\nMaths: $e^{i\\pi} + 1 = 0$, or $$ … $$ on its own line."}
      rows={10}
      spellCheck
      className="block w-full resize-none overflow-hidden bg-transparent font-mono text-[14px] leading-6 placeholder:text-faint focus:outline-none"
    />
  );

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1 border-b border-line pb-2">
        {view !== "preview" &&
          tools.map((t) => (
            <button key={t.label} type="button" onClick={t.run} title={t.label} aria-label={t.label} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink">
              <t.icon className="size-4" />
            </button>
          ))}
        <div className="ml-auto flex rounded-lg bg-sunken p-0.5">
          {(
            [
              ["write", Pencil, "Write"],
              ["split", Columns2, "Side by side"],
              ["preview", Eye, "Preview"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => pick(v)}
              title={label}
              aria-pressed={view === v}
              className={cn("flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium", view === v ? "bg-surface text-ink shadow-soft" : "text-muted hover:text-ink", v === "split" && "max-lg:hidden")}
            >
              <Icon className="size-3.5" />
              <span className="max-sm:hidden">{label}</span>
            </button>
          ))}
        </div>
      </div>
      {view === "write" && editor}
      {view === "preview" && <Preview value={value} onChange={onChange} />}
      {view === "split" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">{editor}</div>
          <div className="min-w-0 border-l border-line pl-6">
            <Preview value={value} onChange={onChange} />
          </div>
        </div>
      )}
    </div>
  );
}

function Preview({ value, onChange }: { value: string; onChange: (body: string) => void }) {
  const [html, setHtml] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const lib = useRef<typeof import("./markdown") | null>(null);

  // Render shortly after typing stops, so long notes stay smooth to type in.
  useEffect(() => {
    let alive = true;
    const t = setTimeout(
      () =>
        void loadRenderer().then((m) => {
          lib.current = m;
          if (alive) setHtml(m.renderMarkdown(value));
        }),
      html === null ? 0 : 120,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Checklist boxes can be ticked right here: it updates the Markdown.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input, n) => {
      input.disabled = false;
      input.onclick = (e) => {
        e.preventDefault();
        if (lib.current) onChange(lib.current.toggleTask(value, n));
      };
    });
  }, [html, value, onChange]);

  if (html === null) return <p className="text-[14px] text-faint">Preparing the preview…</p>;
  if (!value.trim()) return <p className="text-[14px] text-faint">Nothing to preview yet.</p>;
  return <div ref={box} className="md-body" dangerouslySetInnerHTML={{ __html: html }} />;
}
