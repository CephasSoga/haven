import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/utils";

/*
 * Drawings: a list of them (kept like other settings), each with as many pages as you like. What's drawn on a
 * page is a PNG in IndexedDB on this device (pictures are too big to sync), with a small thumbnail next to it.
 */

export type Template = "blank" | "grid" | "lines" | "dots";

export type Page = { id: string; width: number; height: number; background: string; template: Template };

export type Drawing = { id: string; name: string; pages: Page[]; createdAt: number; updatedAt: number };

export const SIZES: { id: string; label: string; width: number; height: number }[] = [
  { id: "wide", label: "Widescreen", width: 1920, height: 1080 },
  { id: "a4", label: "A4 portrait", width: 1240, height: 1754 },
  { id: "a4l", label: "A4 landscape", width: 1754, height: 1240 },
  { id: "square", label: "Square", width: 1600, height: 1600 },
  { id: "small", label: "Small", width: 1024, height: 768 },
];

export const newPage = (p: Partial<Page> = {}): Page => ({ id: uid(), width: 1920, height: 1080, background: "#ffffff", template: "blank", ...p });

type PaintState = {
  drawings: Drawing[];
  create: (name: string, page: Partial<Page>) => string;
  update: (id: string, patch: Partial<Omit<Drawing, "id">>) => void;
  remove: (id: string) => void;
};

export const usePaint = create<PaintState>()(
  persist(
    (set) => ({
      drawings: [],
      create: (name, page) => {
        const id = uid();
        const now = Date.now();
        set((s) => ({ drawings: [{ id, name, pages: [newPage(page)], createdAt: now, updatedAt: now }, ...s.drawings] }));
        return id;
      },
      update: (id, patch) => set((s) => ({ drawings: s.drawings.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d)) })),
      remove: (id) => set((s) => ({ drawings: s.drawings.filter((d) => d.id !== id) })),
    }),
    { name: "haven:paint", version: 1 },
  ),
);

/* ---------- Pictures, on this device ---------- */

let dbPromise: Promise<IDBDatabase> | null = null;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("haven-paint", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("images");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const t = d.transaction("images", mode);
    const req = fn(t.objectStore("images"));
    t.oncomplete = () => resolve((req ? req.result : undefined) as T);
    t.onerror = () => reject(t.error);
  });
}

export const loadInk = (pageId: string) => tx<Blob | undefined>("readonly", (s) => s.get(pageId));
export const saveInk = (pageId: string, blob: Blob) => tx<void>("readwrite", (s) => s.put(blob, pageId));
export const loadThumb = (pageId: string) => tx<Blob | undefined>("readonly", (s) => s.get(`thumb:${pageId}`));
export const saveThumb = (pageId: string, blob: Blob) => tx<void>("readwrite", (s) => s.put(blob, `thumb:${pageId}`));
export async function forgetPages(ids: string[]) {
  await tx<void>("readwrite", (s) => {
    for (const id of ids) {
      s.delete(id);
      s.delete(`thumb:${id}`);
    }
  });
}

/* ---------- Drawing a page's background ---------- */

/** The page itself: its colour and its ruling (grid, lines or dots), drawn under the ink. */
export function paintBackground(ctx: CanvasRenderingContext2D, p: Page, k = 1) {
  ctx.fillStyle = p.background;
  ctx.fillRect(0, 0, p.width, p.height);
  if (p.template === "blank") return;
  const step = Math.round(Math.min(p.width, p.height) / 28);
  ctx.save();
  ctx.strokeStyle = "rgba(60, 90, 140, 0.18)";
  ctx.fillStyle = "rgba(60, 90, 140, 0.32)";
  // Thicker on big pages, so the ruling still shows when the page is shrunk to fit a phone.
  // k: how much the page is shrunk where it's drawn. Lines stay at least one screen pixel wide.
  const w = Math.max(1, Math.round(Math.min(p.width, p.height) / 500), 1 / k);
  const off = k === 1 ? (w % 2) / 2 : 0;
  ctx.lineWidth = w;
  if (p.template === "dots") {
    const d = w * 2.5;
    for (let x = step; x < p.width; x += step) for (let y = step; y < p.height; y += step) ctx.fillRect(x - d / 2, y - d / 2, d, d);
  } else {
    ctx.beginPath();
    for (let y = step * (p.template === "lines" ? 2 : 1); y < p.height; y += step) {
      ctx.moveTo(0, y + off);
      ctx.lineTo(p.width, y + off);
    }
    if (p.template === "grid")
      for (let x = step; x < p.width; x += step) {
        ctx.moveTo(x + off, 0);
        ctx.lineTo(x + off, p.height);
      }
    ctx.stroke();
    if (p.template === "lines") {
      // A margin line, as on school paper.
      ctx.strokeStyle = "rgba(220, 80, 80, 0.3)";
      ctx.beginPath();
      ctx.moveTo(step * 2.5, 0);
      ctx.lineTo(step * 2.5, p.height);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- A PDF of all pages ---------- */

/** Builds a PDF with one JPEG per page (PDFs carry JPEGs as they are, so nothing else is needed). */
export function pdfOf(pages: { width: number; height: number; jpeg: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (x: string | Uint8Array) => {
    const bytes = typeof x === "string" ? enc.encode(x) : x;
    parts.push(bytes as BlobPart);
    length += bytes.length;
  };
  const obj = (n: number, ...body: (string | Uint8Array)[]) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
  };
  push("%PDF-1.4\n");
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const page = 3 + i * 3;
    // 96 pixels to the inch, as screens count.
    const w = (p.width * 0.75).toFixed(2);
    const h = (p.height * 0.75).toFixed(2);
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im${i} ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im${i} Do Q`;
    obj(page + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(page + 2, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, "\nendstream");
  });
  const xref = length;
  const count = 3 + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}
