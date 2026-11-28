import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, Brush, Circle, Copy, Download, Eraser, FileDown, Highlighter, ImagePlus, Minus, SquareDashedMousePointer, PaintBucket,
  Pencil, Pipette, Plus, Redo2, Settings2, Slash, Square, Trash2, Type, Undo2, ZoomIn, ZoomOut,
} from "lucide-react";
import { Button, Modal, Segmented, Select } from "@/components/ui";
import { ask } from "@/components/confirm";
import { cn } from "@/lib/utils";
import { forgetPages, loadInk, loadThumb, newPage, paintBackground, pdfOf, saveInk, saveThumb, SIZES, usePaint, type Drawing, type Page, type Template } from "./store";

type Tool = "select" | "pencil" | "brush" | "highlighter" | "eraser" | "line" | "rect" | "ellipse" | "fill" | "text" | "picker";
type ShapeStyle = "outline" | "fill" | "both";
type Pt = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

const TOOLS: { id: Tool; label: string; icon: typeof Pencil; key: string }[] = [
  { id: "select", label: "Select", icon: SquareDashedMousePointer, key: "s" },
  { id: "pencil", label: "Pencil", icon: Pencil, key: "p" },
  { id: "brush", label: "Brush", icon: Brush, key: "b" },
  { id: "highlighter", label: "Highlighter", icon: Highlighter, key: "h" },
  { id: "eraser", label: "Eraser", icon: Eraser, key: "e" },
  { id: "line", label: "Line", icon: Slash, key: "l" },
  { id: "rect", label: "Rectangle", icon: Square, key: "r" },
  { id: "ellipse", label: "Ellipse", icon: Circle, key: "o" },
  { id: "fill", label: "Fill", icon: PaintBucket, key: "f" },
  { id: "text", label: "Text", icon: Type, key: "t" },
  { id: "picker", label: "Pick a colour", icon: Pipette, key: "i" },
];

/** The classic palette. */
const PALETTE = [
  "#000000", "#7f7f7f", "#880015", "#ed1c24", "#ff7f27", "#fff200", "#22b14c", "#00a2e8", "#3f48cc", "#a349a4",
  "#ffffff", "#c3c3c3", "#b97a57", "#ffaec9", "#ffc90e", "#efe4b0", "#b5e61d", "#99d9ea", "#7092be", "#c8bfe7",
];

const FONTS = [
  { id: "sans", label: "Sans", css: '"Inter Variable", system-ui, sans-serif' },
  { id: "serif", label: "Serif", css: '"Instrument Serif", Georgia, serif' },
  { id: "mono", label: "Mono", css: "ui-monospace, Consolas, monospace" },
  { id: "hand", label: "Handwriting", css: '"Segoe Print", "Comic Sans MS", "Bradley Hand", cursive' },
];

const blobOf = (c: HTMLCanvasElement, type = "image/png", quality?: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't save the picture"))), type, quality));

const download = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

const hexToRgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** Fills the area of similar colour around a point (on the ink layer), like Paint's bucket. */
function floodFill(ctx: CanvasRenderingContext2D, x0: number, y0: number, hex: string, alpha: number) {
  const { width: w, height: h } = ctx.canvas;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const start = at(x0, y0);
  const target = [d[start], d[start + 1], d[start + 2], d[start + 3]];
  const [r, g, b] = hexToRgb(hex);
  const a = Math.round(alpha * 255);
  if (target[0] === r && target[1] === g && target[2] === b && target[3] === a) return;
  const tol = 48;
  const like = (i: number) => Math.abs(d[i] - target[0]) + Math.abs(d[i + 1] - target[1]) + Math.abs(d[i + 2] - target[2]) + Math.abs(d[i + 3] - target[3]) <= tol;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [x0, y0];
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    while (x >= 0 && like(at(x, y)) && !seen[y * w + x]) x--;
    x++;
    let up = false;
    let down = false;
    while (x < w && like(at(x, y)) && !seen[y * w + x]) {
      const i = at(x, y);
      seen[y * w + x] = 1;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = a;
      if (y > 0) {
        const ok = !seen[(y - 1) * w + x] && like(at(x, y - 1));
        if (ok && !up) stack.push(x, y - 1);
        up = ok;
      }
      if (y < h - 1) {
        const ok = !seen[(y + 1) * w + x] && like(at(x, y + 1));
        if (ok && !down) stack.push(x, y + 1);
        down = ok;
      }
      x++;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** A smooth line through the points a finger or mouse passed. */
function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length < 3) {
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x + 0.01, last.y + 0.01);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const mid = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mid.x, mid.y);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawShape(ctx: CanvasRenderingContext2D, kind: "line" | "rect" | "ellipse", a: Pt, b0: Pt, square: boolean, o: { stroke: string; fill: string; style: ShapeStyle; width: number; alpha: number }) {
  let b = b0;
  if (square) {
    if (kind === "line") {
      // Snap to the nearest 45°.
      const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      b = { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
    } else {
      const s = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      b = { x: a.x + Math.sign(b.x - a.x || 1) * s, y: a.y + Math.sign(b.y - a.y || 1) * s };
    }
  }
  ctx.save();
  ctx.globalAlpha = o.alpha;
  ctx.lineWidth = o.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = o.stroke;
  ctx.fillStyle = kind === "line" ? o.stroke : o.style === "both" ? o.fill : o.stroke;
  ctx.beginPath();
  if (kind === "line") {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    if (kind === "rect") ctx.rect(x, y, w, h);
    else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (o.style !== "outline") ctx.fill();
    if (o.style !== "fill") ctx.stroke();
  }
  ctx.restore();
}

/** Something lifted off the page (moved, pasted, inserted), floating until it's put down. */
type Floating = { canvas: HTMLCanvasElement; x: number; y: number };

export function Editor({ drawing, onBack }: { drawing: Drawing; onBack: () => void }) {
  const { update } = usePaint.getState();
  const [index, setIndex] = useState(0);
  const page = drawing.pages[Math.min(index, drawing.pages.length - 1)];
  const [tool, setTool] = useState<Tool>("brush");
  const [colors, setColors] = useState<[string, string]>(["#000000", "#ffffff"]);
  const [size, setSize] = useState(6);
  const [fontSize, setFontSize] = useState(40);
  const [font, setFont] = useState(FONTS[0].id);
  const [opacity, setOpacity] = useState(1);
  const [shape, setShape] = useState<ShapeStyle>("outline");
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [fit, setFit] = useState(0.5);
  const [textAt, setTextAt] = useState<Pt | null>(null);
  const [text, setText] = useState("");
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [, rerender] = useState(0);

  const bg = useRef<HTMLCanvasElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const scale = zoom === "fit" ? fit : zoom;
  const ictx = () => ink.current!.getContext("2d", { willReadFrequently: tool === "fill" || tool === "picker" })!;

  /* ----- Undo and redo (per page): pictures of the ink before each change ----- */
  const history = useRef(new Map<string, { undo: Promise<Blob>[]; redo: Promise<Blob>[] }>());
  const stacks = () => {
    let s = history.current.get(page.id);
    if (!s) history.current.set(page.id, (s = { undo: [], redo: [] }));
    return s;
  };
  const remember = () => {
    const s = stacks();
    s.undo.push(blobOf(ink.current!));
    if (s.undo.length > 40) s.undo.shift();
    s.redo = [];
    rerender((n) => n + 1);
  };
  const restore = async (blob: Blob) => {
    const bmp = await createImageBitmap(blob);
    const c = ictx();
    c.clearRect(0, 0, page.width, page.height);
    c.drawImage(bmp, 0, 0);
    changed();
  };
  const undo = async () => {
    putDown();
    const s = stacks();
    const prev = s.undo.pop();
    if (!prev) return;
    s.redo.push(blobOf(ink.current!));
    await restore(await prev);
    rerender((n) => n + 1);
  };
  const redo = async () => {
    const s = stacks();
    const next = s.redo.pop();
    if (!next) return;
    s.undo.push(blobOf(ink.current!));
    await restore(await next);
    rerender((n) => n + 1);
  };

  /* ----- Saving (a moment after each change) ----- */
  /** The page whose picture is on the canvas right now (saving always goes to this one). */
  const loaded = useRef<Page | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  /** While a page's picture is still being read back, the canvas is empty: saving it then would wipe the page. */
  const loading = useRef(false);
  /** Takes the page's picture (and a small one for the list) at this very moment, then stores them. */
  const storeLoaded = useCallback(() => {
    const p = loaded.current;
    const f = floating.current;
    if ((!pending.current && !f) || loading.current || !p || !ink.current || !bg.current) return Promise.resolve();
    pending.current = false;
    clearTimeout(saveTimer.current);
    // A selection still being moved counts as put down, so nothing is lost by leaving or switching pages.
    let picture = ink.current;
    if (f) {
      picture = document.createElement("canvas");
      picture.width = ink.current.width;
      picture.height = ink.current.height;
      const pc = picture.getContext("2d")!;
      pc.drawImage(ink.current, 0, 0);
      pc.drawImage(f.canvas, f.x, f.y);
    }
    const full = blobOf(picture);
    const t = document.createElement("canvas");
    t.width = 320;
    t.height = Math.round((p.height / p.width) * 320);
    const c = t.getContext("2d")!;
    c.drawImage(bg.current, 0, 0, t.width, t.height);
    c.drawImage(picture, 0, 0, t.width, t.height);
    const small = blobOf(t, "image/jpeg", 0.8);
    return (async () => {
      await saveInk(p.id, await full);
      const thumb = await small;
      await saveThumb(p.id, thumb);
      setThumbs((all) => {
        if (all[p.id]) URL.revokeObjectURL(all[p.id]);
        return { ...all, [p.id]: URL.createObjectURL(thumb) };
      });
      usePaint.getState().update(drawing.id, {});
    })();
  }, [drawing.id]);
  const saveNow = storeLoaded;
  const changed = () => {
    pending.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void storeLoaded(), 600);
  };
  useEffect(() => () => void storeLoaded(), [storeLoaded]);

  /* ----- Thumbnails of every page ----- */
  useEffect(() => {
    let alive = true;
    void Promise.all(drawing.pages.map(async (p) => [p.id, await loadThumb(p.id).catch(() => undefined)] as const)).then((list) => {
      if (!alive) return;
      setThumbs((old) => {
        const next: Record<string, string> = {};
        for (const [id, blob] of list) next[id] = old[id] ?? (blob ? URL.createObjectURL(blob) : "");
        return next;
      });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing.pages.length]);

  /* ----- Opening a page ----- */
  useLayoutEffect(() => {
    // Anything not yet saved on the page that was showing goes to that page, before the canvas changes.
    void storeLoaded();
    // What was floating on the other page was saved with it; it doesn't come along.
    floating.current = null;
    dragging.current = null;
    setMarquee(null);
    loaded.current = page;
    for (const c of [ink.current!, over.current!]) {
      c.width = page.width;
      c.height = page.height;
    }
    let alive = true;
    loading.current = true;
    void loadInk(page.id)
      .then(async (blob) => {
        if (!alive || !blob) return;
        const bmp = await createImageBitmap(blob);
        // Under anything drawn while it was loading.
        if (alive) {
          const c = ink.current!.getContext("2d")!;
          c.save();
          c.globalCompositeOperation = "destination-over";
          c.drawImage(bmp, 0, 0);
          c.restore();
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!alive) return;
        loading.current = false;
        if (pending.current) changed();
      });
    return () => {
      alive = false;
    };
  }, [page.id, page.width, page.height, page.background, page.template]); // eslint-disable-line react-hooks/exhaustive-deps

  // The paper is drawn at the size it shows on screen: shrinking a full-size grid to fit a phone would make it stripy.
  useLayoutEffect(() => {
    const c = bg.current!;
    const k = Math.min(1, scale * (window.devicePixelRatio || 1));
    c.width = Math.max(1, Math.round(page.width * k));
    c.height = Math.max(1, Math.round(page.height * k));
    const ctx = c.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    paintBackground(ctx, page, k);
  }, [page, scale]);

  // "Fit": the whole page in view.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setFit(Math.max(0.05, Math.min((el.clientWidth - 48) / page.width, (el.clientHeight - 48) / page.height, 1)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page.width, page.height]);

  /* ----- What's drawn on the overlay: a stroke or shape in progress, a selection, something floating ----- */
  const stroke = useRef<{ pts: Pt[]; color: string; width: number; alpha: number } | null>(null);
  const shapeStart = useRef<{ a: Pt; b: Pt; stroke: string; fill: string; square: boolean } | null>(null);
  const erasing = useRef<Pt | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const marqueeStart = useRef<Pt | null>(null);
  const floating = useRef<Floating | null>(null);
  const dragging = useRef<{ dx: number; dy: number } | null>(null);
  const clip = useRef<HTMLCanvasElement | null>(null);

  const redrawOverlay = useCallback(() => {
    const c = over.current?.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, page.width, page.height);
    const s = stroke.current;
    if (s) {
      c.save();
      c.globalAlpha = s.alpha;
      c.strokeStyle = s.color;
      c.lineWidth = s.width;
      c.lineCap = "round";
      c.lineJoin = "round";
      tracePath(c, s.pts);
      c.stroke();
      c.restore();
    }
    const sh = shapeStart.current;
    if (sh && (tool === "line" || tool === "rect" || tool === "ellipse")) drawShape(c, tool, sh.a, sh.b, sh.square, { stroke: sh.stroke, fill: sh.fill, style: shape, width: size, alpha: opacity });
    const f = floating.current;
    const box = f ? { x: f.x, y: f.y, w: f.canvas.width, h: f.canvas.height } : marquee;
    if (f) c.drawImage(f.canvas, f.x, f.y);
    if (box) {
      c.save();
      const px = 1 / scale;
      c.lineWidth = px;
      c.setLineDash([6 * px, 4 * px]);
      c.strokeStyle = "#000";
      c.strokeRect(box.x, box.y, box.w, box.h);
      c.lineDashOffset = 6 * px;
      c.strokeStyle = "#fff";
      c.strokeRect(box.x, box.y, box.w, box.h);
      c.restore();
    }
  }, [page.width, page.height, tool, shape, size, opacity, marquee, scale]);
  useEffect(() => redrawOverlay(), [redrawOverlay]);

  /** Puts down whatever is floating, onto the page. */
  const putDown = useCallback(() => {
    const f = floating.current;
    if (f) {
      ictx().drawImage(f.canvas, f.x, f.y);
      floating.current = null;
      changed();
    }
    setMarquee(null);
    redrawOverlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redrawOverlay]);

  /** Lifts the selected part of the page, so it can be moved. */
  const lift = (r: Rect) => {
    remember();
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(r.w));
    c.height = Math.max(1, Math.round(r.h));
    c.getContext("2d")!.drawImage(ink.current!, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    ictx().clearRect(r.x, r.y, r.w, r.h);
    floating.current = { canvas: c, x: r.x, y: r.y };
    setMarquee(null);
  };

  /** Places a picture (pasted or inserted) floating on the page, shrunk to fit if it's too big. */
  const place = (img: CanvasImageSource & { width: number; height: number }) => {
    putDown();
    remember();
    const k = Math.min(1, (page.width * 0.9) / img.width, (page.height * 0.9) / img.height);
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    floating.current = { canvas: c, x: Math.round((page.width - c.width) / 2), y: Math.round((page.height - c.height) / 2) };
    setTool("select");
    redrawOverlay();
  };

  const selectionRect = (): Rect | null => (floating.current ? { x: floating.current.x, y: floating.current.y, w: floating.current.canvas.width, h: floating.current.canvas.height } : marquee);

  const copy = () => {
    const r = selectionRect();
    if (!r) return false;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(r.w));
    c.height = Math.max(1, Math.round(r.h));
    c.getContext("2d")!.drawImage(floating.current ? floating.current.canvas : ink.current!, floating.current ? 0 : r.x, floating.current ? 0 : r.y, r.w, r.h, 0, 0, r.w, r.h);
    clip.current = c;
    // Also to the system clipboard, where allowed.
    void blobOf(c)
      .then((blob) => navigator.clipboard?.write?.([new ClipboardItem({ "image/png": blob })]))
      .catch(() => undefined);
    return true;
  };
  const erase = () => {
    if (floating.current) {
      floating.current = null;
      changed();
    } else if (marquee) {
      remember();
      ictx().clearRect(marquee.x, marquee.y, marquee.w, marquee.h);
      changed();
    }
    setMarquee(null);
    redrawOverlay();
  };

  /* ----- Pointer ----- */
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = over.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * page.width) / r.width, y: ((e.clientY - r.top) * page.height) / r.height };
  };
  const inside = (p: Pt, r: Rect | null) => !!r && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;

  const commitText = () => {
    if (textAt && text.trim()) {
      remember();
      const c = ictx();
      c.save();
      c.globalAlpha = opacity;
      c.fillStyle = colors[0];
      c.font = `${fontSize}px ${FONTS.find((f) => f.id === font)!.css}`;
      c.textBaseline = "top";
      text.split("\n").forEach((line, i) => c.fillText(line, textAt.x, textAt.y + i * fontSize * 1.25));
      c.restore();
      changed();
    }
    setTextAt(null);
    setText("");
  };

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1) return;
    e.preventDefault();
    over.current!.setPointerCapture(e.pointerId);
    const p = at(e);
    const right = e.button === 2;
    const color = right ? colors[1] : colors[0];
    const other = right ? colors[0] : colors[1];
    if (textAt) commitText();
    switch (tool) {
      case "pencil":
      case "brush":
      case "highlighter":
        remember();
        stroke.current = { pts: [p], color, width: tool === "pencil" ? Math.max(1, Math.round(size / 4)) : tool === "highlighter" ? size * 3 : size, alpha: tool === "highlighter" ? 0.35 : opacity };
        redrawOverlay();
        break;
      case "eraser":
        remember();
        erasing.current = p;
        eraseTo(p);
        break;
      case "line":
      case "rect":
      case "ellipse":
        shapeStart.current = { a: p, b: p, stroke: color, fill: other, square: e.shiftKey };
        break;
      case "fill": {
        remember();
        floodFill(ictx(), Math.floor(p.x), Math.floor(p.y), color, opacity);
        changed();
        break;
      }
      case "picker": {
        const px = (c: HTMLCanvasElement) => {
          const k = c.width / page.width;
          return c.getContext("2d", { willReadFrequently: true })!.getImageData(Math.floor(p.x * k), Math.floor(p.y * k), 1, 1).data;
        };
        const d = px(ink.current!)[3] > 10 ? px(ink.current!) : px(bg.current!);
        const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        setColors((c) => (right ? [c[0], hex] : [hex, c[1]]));
        setTool("brush");
        break;
      }
      case "text":
        setTextAt(p);
        setText("");
        break;
      case "select": {
        const f = floating.current;
        if (f && inside(p, { x: f.x, y: f.y, w: f.canvas.width, h: f.canvas.height })) {
          dragging.current = { dx: p.x - f.x, dy: p.y - f.y };
        } else if (!f && marquee && inside(p, marquee)) {
          lift(marquee);
          dragging.current = { dx: p.x - marquee.x, dy: p.y - marquee.y };
        } else {
          putDown();
          marqueeStart.current = p;
          setMarquee(null);
        }
        break;
      }
    }
  };

  const eraseTo = (p: Pt) => {
    const c = ictx();
    const from = erasing.current ?? p;
    c.save();
    c.globalCompositeOperation = "destination-out";
    c.lineWidth = size * 2;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(p.x + 0.01, p.y + 0.01);
    c.stroke();
    c.restore();
    erasing.current = p;
  };

  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!e.buttons) return;
    const p = at(e);
    if (stroke.current) {
      stroke.current.pts.push(p);
      redrawOverlay();
    } else if (erasing.current) eraseTo(p);
    else if (shapeStart.current) {
      shapeStart.current.b = p;
      shapeStart.current.square = e.shiftKey;
      redrawOverlay();
    } else if (dragging.current && floating.current) {
      floating.current.x = Math.round(p.x - dragging.current.dx);
      floating.current.y = Math.round(p.y - dragging.current.dy);
      redrawOverlay();
    } else if (marqueeStart.current) {
      const a = marqueeStart.current;
      const x = Math.max(0, Math.min(a.x, p.x));
      const y = Math.max(0, Math.min(a.y, p.y));
      setMarquee({ x, y, w: Math.min(page.width, Math.max(a.x, p.x)) - x, h: Math.min(page.height, Math.max(a.y, p.y)) - y });
    }
  };

  const up = () => {
    const s = stroke.current;
    if (s) {
      const c = ictx();
      c.save();
      c.globalAlpha = s.alpha;
      c.strokeStyle = s.color;
      c.lineWidth = s.width;
      c.lineCap = "round";
      c.lineJoin = "round";
      tracePath(c, s.pts);
      c.stroke();
      c.restore();
      stroke.current = null;
      changed();
    }
    if (erasing.current) {
      erasing.current = null;
      changed();
    }
    const sh = shapeStart.current;
    if (sh && (tool === "line" || tool === "rect" || tool === "ellipse")) {
      if (Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) > 2) {
        remember();
        drawShape(ictx(), tool, sh.a, sh.b, sh.square, { stroke: sh.stroke, fill: sh.fill, style: shape, width: size, alpha: opacity });
        changed();
      }
      shapeStart.current = null;
    }
    if (marqueeStart.current) {
      marqueeStart.current = null;
      setMarquee((m) => (m && m.w > 3 && m.h > 3 ? m : null));
    }
    dragging.current = null;
    redrawOverlay();
  };

  /* ----- Keyboard and clipboard ----- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable]");
      if (typing) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") (e.preventDefault(), e.shiftKey ? void redo() : void undo());
      else if (mod && k === "y") (e.preventDefault(), void redo());
      else if (mod && k === "a") (e.preventDefault(), putDown(), setTool("select"), setMarquee({ x: 0, y: 0, w: page.width, h: page.height }));
      else if (mod && k === "c") copy() && e.preventDefault();
      else if (mod && k === "x") copy() && (e.preventDefault(), erase());
      else if (mod && k === "s") (e.preventDefault(), void saveNow());
      else if (k === "delete" || k === "backspace") selectionRect() && (e.preventDefault(), erase());
      else if (k === "escape" || k === "enter") floating.current || marquee ? (e.preventDefault(), putDown()) : undefined;
      else if (k.startsWith("arrow") && floating.current) {
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        floating.current.x += k === "arrowleft" ? -n : k === "arrowright" ? n : 0;
        floating.current.y += k === "arrowup" ? -n : k === "arrowdown" ? n : 0;
        redrawOverlay();
      } else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x.key === k);
        if (t) changeTool(t.id);
        if (k === "x") setColors(([a, b]) => [b, a]);
        if (k === "[") setSize((s) => Math.max(1, s - 2));
        if (k === "]") setSize((s) => Math.min(120, s + 2));
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        void createImageBitmap(file).then(place);
      } else if (clip.current) {
        e.preventDefault();
        place(clip.current);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  const changeTool = (t: Tool) => {
    if (textAt) commitText();
    if (t !== "select") putDown();
    setTool(t);
  };

  /* ----- Pages ----- */
  const goTo = async (i: number) => {
    putDown();
    if (textAt) commitText();
    await saveNow();
    setIndex(Math.max(0, Math.min(i, drawing.pages.length - 1)));
  };
  const setPages = (pages: Page[]) => update(drawing.id, { pages });
  const addPage = async () => {
    await saveNow();
    const p = newPage({ width: page.width, height: page.height, background: page.background, template: page.template });
    const pages = [...drawing.pages];
    pages.splice(index + 1, 0, p);
    setPages(pages);
    setIndex(index + 1);
  };
  const duplicatePage = async (i: number) => {
    await saveNow();
    const src = drawing.pages[i];
    const p = newPage({ width: src.width, height: src.height, background: src.background, template: src.template });
    const blob = await loadInk(src.id);
    if (blob) await saveInk(p.id, blob);
    const thumb = await loadThumb(src.id);
    if (thumb) await saveThumb(p.id, thumb);
    const pages = [...drawing.pages];
    pages.splice(i + 1, 0, p);
    setPages(pages);
    setIndex(i + 1);
  };
  const deletePage = async (i: number) => {
    if (drawing.pages.length === 1) return;
    if (!(await ask({ title: `Delete page ${i + 1}?`, body: "What's drawn on it goes too.", confirmLabel: "Delete", danger: true }))) return;
    const gone = drawing.pages[i];
    if (i === index) pending.current = false;
    setPages(drawing.pages.filter((_, j) => j !== i));
    void forgetPages([gone.id]);
    setIndex(Math.max(0, Math.min(index > i ? index - 1 : index, drawing.pages.length - 2)));
  };
  const movePage = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= drawing.pages.length) return;
    const pages = [...drawing.pages];
    [pages[i], pages[j]] = [pages[j], pages[i]];
    setPages(pages);
    if (index === i) setIndex(j);
    else if (index === j) setIndex(i);
  };
  const changePage = async (patch: Partial<Page>) => {
    putDown();
    pending.current = true;
    await saveNow();
    if (patch.width || patch.height) history.current.delete(page.id);
    setPages(drawing.pages.map((p) => (p.id === page.id ? { ...p, ...patch } : p)));
  };

  /* ----- Export ----- */
  const composite = async (p: Page, live: boolean, type: string, quality?: number) => {
    const c = document.createElement("canvas");
    c.width = p.width;
    c.height = p.height;
    const ctx = c.getContext("2d")!;
    paintBackground(ctx, p);
    if (live) ctx.drawImage(ink.current!, 0, 0);
    else {
      const blob = await loadInk(p.id);
      if (blob) ctx.drawImage(await createImageBitmap(blob), 0, 0);
    }
    return blobOf(c, type, quality);
  };
  const safeName = drawing.name.replace(/[\\/:*?"<>|]+/g, "").trim() || "Drawing";
  const exportPng = async () => {
    putDown();
    download(await composite(page, true, "image/png"), `${safeName}${drawing.pages.length > 1 ? ` - page ${index + 1}` : ""}.png`);
  };
  const exportPdf = async () => {
    putDown();
    setExporting(true);
    try {
      await saveNow();
      const pages = [];
      for (const [i, p] of drawing.pages.entries()) {
        const jpeg = new Uint8Array(await (await composite(p, i === index, "image/jpeg", 0.92)).arrayBuffer());
        pages.push({ width: p.width, height: p.height, jpeg });
      }
      download(pdfOf(pages), `${safeName}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  const s = stacks();
  const shapeTool = tool === "line" || tool === "rect" || tool === "ellipse";

  return (
    // As tall as the screen leaves room for: under the phone's top bar and above its bottom menu (and the player).
    <div className="flex h-[calc(100dvh-13.5rem-var(--player-space,0px))] min-h-[32rem] flex-col gap-3 md:h-[calc(100dvh-5.5rem-var(--player-space,0px))]">
      {/* Top: name, undo, export */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void saveNow().then(onBack)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted hover:bg-sunken hover:text-ink">
          <ArrowLeft className="size-4" /> Drawings
        </button>
        <input
          value={drawing.name}
          onChange={(e) => update(drawing.id, { name: e.target.value })}
          className="min-w-[11rem] flex-1 bg-transparent font-serif text-2xl focus:outline-none"
          aria-label="Drawing name"
        />
        <div className="flex items-center gap-2 max-md:w-full max-md:justify-between">
        <Button size="sm" variant="ghost" onClick={() => void undo()} disabled={!s.undo.length} title="Undo (Ctrl+Z)">
          <Undo2 className="size-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void redo()} disabled={!s.redo.length} title="Redo (Ctrl+Y)">
          <Redo2 className="size-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} title="Insert a picture">
          <ImagePlus className="size-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(true)} title="Page size and paper">
          <Settings2 className="size-4" />
        </Button>
        <Button size="sm" onClick={() => void exportPng()} title="This page as a picture">
          <Download className="size-3.5" /> PNG
        </Button>
        <Button size="sm" onClick={() => void exportPdf()} disabled={exporting} title="Every page, as one PDF">
          <FileDown className="size-3.5" /> {exporting ? "…" : "PDF"}
        </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void createImageBitmap(f).then(place);
          }}
        />
      </div>

      {/* Tools and colours */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-soft">
        <div className="flex gap-0.5 max-md:w-full max-md:overflow-x-auto md:flex-wrap">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              onClick={() => changeTool(t.id)}
              title={`${t.label} (${t.key.toUpperCase()})`}
              aria-label={t.label}
              aria-pressed={tool === t.id}
              className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors", tool === t.id ? "bg-ink text-canvas" : "text-muted hover:bg-sunken hover:text-ink")}
            >
              <t.icon className="size-[18px]" />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {/* Main and second colour, as in Paint: click (main) or right-click (second) a swatch. */}
          <div className="relative size-10 shrink-0" title="Main and second colour (X swaps them)">
            <label className="absolute bottom-0 right-0 size-6 cursor-pointer rounded-md border border-line-strong shadow-soft" style={{ background: colors[1] }}>
              <input type="color" value={colors[1]} onChange={(e) => setColors([colors[0], e.target.value])} className="sr-only" aria-label="Second colour" />
            </label>
            <label className="absolute left-0 top-0 size-6 cursor-pointer rounded-md border border-line-strong shadow-soft" style={{ background: colors[0] }}>
              <input type="color" value={colors[0]} onChange={(e) => setColors([e.target.value, colors[1]])} className="sr-only" aria-label="Main colour" />
            </label>
          </div>
          <div className="grid grid-cols-10 gap-0.5">
            {PALETTE.map((c) => (
              <button
                key={c}
                onClick={() => setColors([c, colors[1]])}
                onContextMenu={(e) => (e.preventDefault(), setColors([colors[0], c]))}
                aria-label={`Colour ${c}`}
                className="size-[18px] rounded-[4px] border border-black/15"
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        {/* One row of a fixed height, whatever the tool, so the page doesn't jump when you pick another. */}
        <div className="flex h-11 min-w-0 shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden whitespace-nowrap text-[12px] text-muted">
          {tool === "text" ? (
            <>
              <Select value={font} onChange={(e) => setFont(e.target.value)} className="h-8 w-32 text-[12px]" aria-label="Font">
                {FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-2">
                Size
                <input type="range" min={10} max={200} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-24" />
                <span className="w-7 tabular">{fontSize}</span>
              </label>
            </>
          ) : (
            tool !== "select" &&
            tool !== "picker" &&
            tool !== "fill" && (
              <label className="flex items-center gap-2">
                Size
                <input type="range" min={1} max={120} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-24" />
                <span className="w-7 tabular">{size}</span>
              </label>
            )
          )}
          {tool !== "eraser" && tool !== "select" && tool !== "picker" && tool !== "highlighter" && (
            <label className="flex items-center gap-2">
              Opacity
              <input type="range" min={0.1} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-20" />
            </label>
          )}
          {(tool === "rect" || tool === "ellipse") && (
            <Segmented<ShapeStyle>
              layoutId="paint-shape"
              value={shape}
              onChange={setShape}
              options={[
                { value: "outline", label: "Outline" },
                { value: "fill", label: "Filled" },
                { value: "both", label: "Both" },
              ]}
            />
          )}
          {shapeTool && <span className="text-faint">Shift: straight / square / circle</span>}
          {tool === "select" && (
            <span className="text-faint">
              Drag to select, then drag it to move. Ctrl+C, Ctrl+X, Ctrl+V, Delete. Enter puts it down.
            </span>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col-reverse">
        {/* Pages */}
        <div className="flex shrink-0 gap-2 overflow-auto md:w-36 md:flex-col">
          {drawing.pages.map((p, i) => (
            <div key={p.id} className="group relative shrink-0">
              <button
                onClick={() => void goTo(i)}
                className={cn("block overflow-hidden rounded-lg border-2 bg-white transition-colors", i === index ? "border-cal" : "border-transparent hover:border-line-strong")}
                style={{ width: 120, aspectRatio: `${p.width} / ${p.height}` }}
                aria-label={`Page ${i + 1}`}
              >
                {thumbs[p.id] ? <img src={thumbs[p.id]} alt="" className="size-full object-cover" /> : <div className="size-full" style={{ background: p.background }} />}
              </button>
              <span className="absolute bottom-1 left-1.5 rounded bg-black/55 px-1 text-[10px] font-medium text-white">{i + 1}</span>
              {/* Shown on hover; on the open page always, so they can be reached by touch too. */}
              <div className={cn("absolute right-1 top-1 gap-0.5", i === index ? "flex" : "hidden group-hover:flex")}>
                {i > 0 && <PageButton label="Move up" onClick={() => movePage(i, -1)} icon={ArrowUp} />}
                {i < drawing.pages.length - 1 && <PageButton label="Move down" onClick={() => movePage(i, 1)} icon={ArrowDown} />}
                <PageButton label="Duplicate" onClick={() => void duplicatePage(i)} icon={Copy} />
                {drawing.pages.length > 1 && <PageButton label="Delete" onClick={() => void deletePage(i)} icon={Trash2} />}
              </div>
            </div>
          ))}
          <button onClick={() => void addPage()} className="flex shrink-0 items-center justify-center gap-1 rounded-lg border-2 border-dashed border-line-strong py-3 text-[12px] font-medium text-muted hover:text-ink md:w-[120px]" style={{ minWidth: 120 }}>
            <Plus className="size-4" /> Page
          </button>
        </div>

        {/* The page */}
        <div ref={wrap} className="relative min-h-0 flex-1 overflow-auto rounded-2xl bg-sunken" onWheel={(e) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          setZoom(Math.max(0.1, Math.min(4, scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
        }}>
          <div className="flex min-h-full min-w-full items-center justify-center p-6" style={{ width: page.width * scale + 48, height: page.height * scale + 48 }}>
            <div className="relative shadow-float" style={{ width: page.width * scale, height: page.height * scale }}>
              <canvas ref={bg} className="absolute inset-0 size-full" />
              <canvas ref={ink} className="absolute inset-0 size-full" />
              <canvas
                ref={over}
                className={cn("absolute inset-0 size-full touch-none", tool === "text" ? "cursor-text" : tool === "select" ? "cursor-default" : "cursor-crosshair")}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                onContextMenu={(e) => e.preventDefault()}
              />
              {textAt && (
                <textarea
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onBlur={commitText}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") (e.stopPropagation(), setTextAt(null), setText(""));
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) (e.preventDefault(), commitText());
                  }}
                  placeholder="Type…"
                  rows={Math.max(1, text.split("\n").length)}
                  className="absolute resize-none overflow-hidden border border-dashed border-cal bg-transparent p-0 outline-none"
                  style={{
                    left: textAt.x * scale,
                    top: textAt.y * scale,
                    font: `${fontSize * scale}px ${FONTS.find((f) => f.id === font)!.css}`,
                    lineHeight: 1.25,
                    color: colors[0],
                    opacity,
                    minWidth: 120,
                    width: Math.max(120, ...text.split("\n").map((l) => l.length * fontSize * scale * 0.6 + 20)),
                  }}
                />
              )}
            </div>
          </div>
          <div className="sticky bottom-3 left-3 z-10 flex w-fit items-center gap-1 rounded-xl border border-line bg-raised p-1 text-[12px] shadow-soft">
            <button onClick={() => setZoom(Math.max(0.1, scale / 1.25))} className="rounded-md p-1.5 hover:bg-sunken" aria-label="Zoom out">
              <ZoomOut className="size-4" />
            </button>
            <button onClick={() => setZoom("fit")} className={cn("rounded-md px-2 py-1 tabular hover:bg-sunken", zoom === "fit" && "font-semibold")}>
              {Math.round(scale * 100)}%
            </button>
            <button onClick={() => setZoom(Math.min(4, scale * 1.25))} className="rounded-md p-1.5 hover:bg-sunken" aria-label="Zoom in">
              <ZoomIn className="size-4" />
            </button>
            <button onClick={() => setZoom(1)} className="rounded-md px-2 py-1 hover:bg-sunken" title="Actual size">
              1:1
            </button>
            <span className="px-2 text-faint">
              Page {index + 1} of {drawing.pages.length}
            </span>
          </div>
        </div>
      </div>

      <PageSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} page={page} onChange={(p) => void changePage(p)} />
    </div>
  );
}

function PageButton({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: typeof Minus }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className="flex size-6 items-center justify-center rounded-md bg-black/55 text-white hover:bg-black/75">
      <Icon className="size-3.5" />
    </button>
  );
}

const TEMPLATES: { value: Template; label: string }[] = [
  { value: "blank", label: "Blank" },
  { value: "grid", label: "Grid" },
  { value: "lines", label: "Lines" },
  { value: "dots", label: "Dots" },
];
const PAPERS = ["#ffffff", "#fbf7ee", "#f4f1ea", "#eef3f8", "#fff7d6", "#1f2328", "#000000"];

function PageSettings({ open, onClose, page, onChange }: { open: boolean; onClose: () => void; page: Page; onChange: (p: Partial<Page>) => void }) {
  const current = SIZES.find((s) => s.width === page.width && s.height === page.height)?.id ?? "custom";
  return (
    <Modal open={open} onClose={onClose} title="This page" size="sm">
      <div className="flex flex-col gap-5">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Size
          <Select
            value={current}
            onChange={(e) => {
              const s = SIZES.find((x) => x.id === e.target.value);
              if (s) onChange({ width: s.width, height: s.height });
            }}
          >
            {current === "custom" && <option value="custom">{`${page.width} × ${page.height}`}</option>}
            {SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({s.width} × {s.height})
              </option>
            ))}
          </Select>
          <span className="text-[12px] font-normal text-faint">What's drawn stays where it is (from the top left).</span>
        </label>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Paper
          <Segmented<Template> layoutId="paint-template" value={page.template} onChange={(template) => onChange({ template })} options={TEMPLATES} />
        </div>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">
          Colour
          <div className="flex flex-wrap items-center gap-2">
            {PAPERS.map((c) => (
              <button
                key={c}
                onClick={() => onChange({ background: c })}
                aria-label={`Paper ${c}`}
                className={cn("size-8 rounded-full border border-line-strong", page.background === c && "ring-2 ring-cal ring-offset-2 ring-offset-surface")}
                style={{ background: c }}
              />
            ))}
            <input type="color" value={page.background} onChange={(e) => onChange({ background: e.target.value })} className="size-8 cursor-pointer rounded-full" aria-label="Another colour" />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
}
