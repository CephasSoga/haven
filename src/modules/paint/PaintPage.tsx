import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { formatDistanceToNowStrict } from "date-fns";
import { Copy, Palette, Plus, Trash2 } from "lucide-react";
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Segmented } from "@/components/ui";
import { ask } from "@/components/confirm";
import { cn } from "@/lib/utils";
import { Editor } from "./Editor";
import { forgetPages, loadInk, loadThumb, newPage, saveInk, saveThumb, SIZES, usePaint, type Drawing, type Template } from "./store";

export function PaintPage() {
  const [params, setParams] = useSearchParams();
  const drawings = usePaint((s) => s.drawings);
  const [creating, setCreating] = useState(false);
  const drawing = drawings.find((d) => d.id === params.get("d"));
  if (drawing) return <Editor key={drawing.id} drawing={drawing} onBack={() => setParams({})} />;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Write & draw"
        title="Paint"
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New drawing
          </Button>
        }
      />
      {!drawings.length ? (
        <Card>
          <EmptyState
            icon={<Palette className="size-5" />}
            title="Draw, sketch, annotate"
            body="Brushes, shapes, text, a fill bucket and a colour picker, on as many pages as you like. Export a page as a picture, or the whole drawing as a PDF."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> New drawing
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {drawings.map((d) => (
            <DrawingCard key={d.id} drawing={d} onOpen={() => setParams({ d: d.id })} />
          ))}
        </div>
      )}
      <p className="text-[12px] text-faint">Drawings are kept on this device (pictures are too big to sync). Export them as PNG or PDF to keep a copy elsewhere.</p>
      <NewDrawing open={creating} onClose={() => setCreating(false)} onCreated={(id) => setParams({ d: id })} />
    </div>
  );
}

function DrawingCard({ drawing: d, onOpen }: { drawing: Drawing; onOpen: () => void }) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    let url = "";
    void loadThumb(d.pages[0].id).then((b) => {
      if (b) setThumb((url = URL.createObjectURL(b)));
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [d.pages, d.updatedAt]);

  const duplicate = async () => {
    const pages = d.pages.map((p) => newPage({ width: p.width, height: p.height, background: p.background, template: p.template }));
    for (const [i, p] of pages.entries()) {
      const ink = await loadInk(d.pages[i].id);
      if (ink) await saveInk(p.id, ink);
      const t = await loadThumb(d.pages[i].id);
      if (t) await saveThumb(p.id, t);
    }
    const id = usePaint.getState().create(`${d.name} (copy)`, pages[0]);
    usePaint.getState().update(id, { pages });
  };
  const remove = async () => {
    if (!(await ask({ title: `Delete “${d.name}”?`, body: `${d.pages.length} page${d.pages.length === 1 ? "" : "s"} will be deleted from this device.`, confirmLabel: "Delete", danger: true }))) return;
    usePaint.getState().remove(d.id);
    void forgetPages(d.pages.map((p) => p.id));
  };

  const first = d.pages[0];
  return (
    <div className="group relative">
      <button onClick={onOpen} className="flex w-full flex-col overflow-hidden rounded-3xl border border-line bg-surface text-left shadow-card transition-colors hover:border-line-strong">
        <div className="flex items-center justify-center bg-sunken p-4" style={{ aspectRatio: "4 / 3" }}>
          <div className="max-h-full max-w-full overflow-hidden rounded-md shadow-soft" style={{ aspectRatio: `${first.width} / ${first.height}`, height: first.height >= first.width ? "100%" : undefined, width: first.width > first.height ? "100%" : undefined, background: first.background }}>
            {thumb && <img src={thumb} alt="" className="size-full object-cover" />}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="truncate font-medium">{d.name}</div>
          <div className="text-[12px] text-muted">
            {d.pages.length} page{d.pages.length === 1 ? "" : "s"} · {formatDistanceToNowStrict(d.updatedAt, { addSuffix: true })}
          </div>
        </div>
      </button>
      {/* On hover with a mouse; always on touch screens, which have no hover. */}
      <div className="absolute right-3 top-3 flex gap-1 [@media(hover:hover)]:hidden [@media(hover:hover)]:group-hover:flex">
        <button onClick={() => void duplicate()} title="Duplicate" aria-label="Duplicate" className="flex size-8 items-center justify-center rounded-lg bg-raised text-muted shadow-soft hover:text-ink">
          <Copy className="size-4" />
        </button>
        <button onClick={() => void remove()} title="Delete" aria-label="Delete" className="flex size-8 items-center justify-center rounded-lg bg-raised text-muted shadow-soft hover:text-neg">
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

function NewDrawing({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [size, setSize] = useState(SIZES[0].id);
  const [template, setTemplate] = useState<Template>("blank");
  const create = () => {
    const s = SIZES.find((x) => x.id === size)!;
    const id = usePaint.getState().create(name.trim() || "Untitled drawing", { width: s.width, height: s.height, template });
    setName("");
    onClose();
    onCreated(id);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New drawing"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create}>
            Create
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <Field label="Name">{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled drawing" />}</Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Page size</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSize(s.id)}
                className={cn("flex items-center gap-3 rounded-xl border p-3 text-left transition-colors", size === s.id ? "border-ink" : "border-line hover:border-line-strong")}
              >
                <span className="shrink-0 rounded-sm border border-line-strong bg-white" style={{ width: (s.width / Math.max(s.width, s.height)) * 28, height: (s.height / Math.max(s.width, s.height)) * 28 }} />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{s.label}</span>
                  <span className="block text-[11px] text-faint">
                    {s.width} × {s.height}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Paper</span>
          <Segmented<Template>
            layoutId="new-drawing-template"
            value={template}
            onChange={setTemplate}
            options={[
              { value: "blank", label: "Blank" },
              { value: "grid", label: "Grid" },
              { value: "lines", label: "Lines" },
              { value: "dots", label: "Dots" },
            ]}
          />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
