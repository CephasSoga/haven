import { Marked, type TokenizerAndRendererExtension } from "marked";
import katex from "katex";
import DOMPurify from "dompurify";
import "katex/dist/katex.min.css";

/*
 * Notes written in Markdown, with LaTeX maths: $…$ or \(…\) inline, $$…$$ or \[…\] on their own line.
 * Rendered here, on the device (works offline), and cleaned before it's shown.
 */

const tex = (src: string, display: boolean) =>
  katex.renderToString(src, { displayMode: display, throwOnError: false, output: "htmlAndMathml", strict: "ignore", trust: false });

const mathBlock: TokenizerAndRendererExtension = {
  name: "mathBlock",
  level: "block",
  start: (src) => src.match(/^ {0,3}(\$\$|\\\[)/m)?.index,
  tokenizer(src) {
    const m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/.exec(src) ?? /^ {0,3}\\\[([\s\S]+?)\\\][ \t]*(?:\n|$)/.exec(src);
    if (m) return { type: "mathBlock", raw: m[0], text: m[1].trim() };
  },
  renderer: (t) => `<div class="md-math">${tex(t.text as string, true)}</div>\n`,
};

const mathInline: TokenizerAndRendererExtension = {
  name: "mathInline",
  level: "inline",
  start: (src) => src.match(/\$|\\\(/)?.index,
  tokenizer(src) {
    // "$5 and $10" stays money: no space just inside the dollars, and no digit right after the closing one.
    const m = /^\$\$([^$]+?)\$\$/.exec(src) ?? /^\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/.exec(src) ?? /^\\\(([\s\S]+?)\\\)/.exec(src);
    if (m) return { type: "mathInline", raw: m[0], text: m[1] };
  },
  renderer: (t) => tex(t.text as string, (t.raw as string).startsWith("$$")),
};

const md = new Marked({ gfm: true, breaks: true });
md.use({ extensions: [mathBlock, mathInline] });

let hooked = false;
function sanitize(html: string) {
  if (!hooked) {
    // Links open in the browser, never inside Haven.
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    });
    hooked = true;
  }
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true, svg: true, mathMl: true }, ADD_ATTR: ["target"] });
}

/** The note's Markdown as safe HTML. */
export function renderMarkdown(src: string): string {
  return sanitize(md.parse(src, { async: false }) as string);
}

/** Ticks or unticks the nth checklist item ("- [ ] …") in the source. */
export function toggleTask(src: string, n: number): string {
  let i = 0;
  return src.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\]/gm, (all, lead: string, mark: string) => (i++ === n ? `${lead}[${mark === " " ? "x" : " "}]` : all));
}
