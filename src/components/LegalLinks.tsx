import type { ReactNode } from "react";
import { inApp } from "@/lib/platform";

/**
 * Haven's privacy policy, terms and refund policy (public/privacy.html, terms.html, refunds.html). The web app links to its own copy;
 * the installed apps open the hosted one in the browser. VITE_WEB_URL sets that address (another domain, say).
 */
const WEB = ((import.meta.env.VITE_WEB_URL as string | undefined) || "https://use-haven.app/").replace(/\/?$/, "/");
const page = (name: string) => (inApp ? WEB : import.meta.env.BASE_URL) + name;

export const LEGAL = { privacy: page("privacy.html"), terms: page("terms.html"), refunds: page("refunds.html") };

export function LegalLink({ to, className, children }: { to: keyof typeof LEGAL; className?: string; children: ReactNode }) {
  return (
    <a
      href={LEGAL[to]}
      target="_blank"
      rel="noreferrer"
      className={className}
      onClick={
        inApp
          ? (e) => {
              e.preventDefault();
              void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl(LEGAL[to]));
            }
          : undefined
      }
    >
      {children}
    </a>
  );
}
