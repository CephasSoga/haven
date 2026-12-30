import { useCallback } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, Megaphone, X } from "lucide-react";
import { Button, Card, IconButton, Modal } from "@/components/ui";
import { openLink } from "@/lib/platform";
import { markSeen } from "@/lib/seen";
import { useTeamMessages, type TeamMessage } from "@/lib/teamMessages";

/** On the Today page: what the Haven team has to say. Cards stay until closed; a pop-up is shown once. */
export function TeamMessages() {
  const messages = useTeamMessages();
  const popup = messages.find((m) => m.style === "popup");
  const close = useCallback(() => popup && markSeen(popup.id), [popup]);
  return (
    <>
      {messages
        .filter((m) => m.style === "card")
        .slice(0, 2)
        .map((m) => (
          <Card key={m.id} className="flex items-start gap-4 p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-cal-soft text-cal">
              <Megaphone className="size-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium text-muted">From the Haven team</div>
              <h2 className="mt-0.5 font-serif text-2xl leading-tight">{m.title}</h2>
              {m.body && <p className="mt-1.5 max-w-2xl whitespace-pre-line break-words text-[14px] leading-relaxed text-muted">{m.body}</p>}
              <MessageLink message={m} />
            </div>
            <IconButton label="Close this message" onClick={() => markSeen(m.id)} className="-mr-1.5 -mt-1.5 shrink-0">
              <X className="size-4" />
            </IconButton>
          </Card>
        ))}
      <Modal open={!!popup} onClose={close} title={popup?.title ?? ""} size="sm">
        {popup && (
          <>
            {popup.body && <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-muted">{popup.body}</p>}
            <div className="mt-5 flex items-center justify-between gap-3">
              <span className="text-[12px] text-faint">From the Haven team</span>
              <div className="flex items-center gap-2">
                {safeLink(popup.link_url) ? <MessageLink message={popup} primary /> : <Button variant="primary" onClick={close}>OK</Button>}
              </div>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

/** Only web pages over https, and places inside Haven. */
const safeLink = (url: string | null) => (url && /^(https:\/\/|\/(?!\/))/i.test(url) ? url : null);

function MessageLink({ message: m, primary }: { message: TeamMessage; primary?: boolean }) {
  const navigate = useNavigate();
  const url = safeLink(m.link_url);
  if (!url) return null;
  const follow = () => {
    markSeen(m.id);
    if (url.startsWith("/")) navigate(url);
    else void openLink(url);
  };
  return (
    <Button size={primary ? "md" : "sm"} variant={primary ? "primary" : "secondary"} onClick={follow} className={primary ? undefined : "mt-3"}>
      {m.link_label || "Learn more"} <ArrowRight className="size-3.5" />
    </Button>
  );
}
