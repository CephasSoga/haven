import type { ReactNode } from "react";
import { inApp } from "@/lib/platform";

/**
 * Haven's privacy policy and terms (public/privacy.html, public/terms.html). The web app links to its own copy;
 * the installed apps open the hosted one in the browser. VITE_WEB_URL sets that address (e.g. your own domain later).
 */
const WEB = ((import.meta.env.VITE_WEB_URL as string | undefined) || "https://cephassoga.github.io/haven/").replace(/\/?$/, "/");
const page = (name: string) => (inApp ? WEB : import.meta.env.BASE_URL) + name;

export const LEGAL = { privacy: page("privacy.html"), terms: page("terms.html") };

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
