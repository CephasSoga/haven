import { useMemo } from "react";
import { Link } from "react-router";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { markSeen, useSeen } from "@/lib/seen";
import { buildRecap, isEmptyRecap, recapSeason, recapYear, useRecapData } from "./recap";

/** On the Today page from mid-December to the end of January, if there's anything to look back on. */
export function RecapCard() {
  const year = recapYear();
  const closed = useSeen((s) => !!s.ids[`recap-${year}`]);
  return recapSeason() && !closed ? <Offer year={year} /> : null;
}

function Offer({ year }: { year: number }) {
  const { data } = useRecapData();
  const empty = useMemo(() => isEmptyRecap(buildRecap(data, year)), [data, year]);
  if (empty) return null;
  return (
    <div className="relative overflow-hidden rounded-3xl text-white shadow-card" style={{ background: "linear-gradient(120deg, #2a2456, #6a4c93)" }}>
      <Link to={`/recap?year=${year}`} className="group flex items-center gap-5 p-6 pr-14">
        <span className="hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 sm:flex">
          <Sparkles className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block font-serif text-[28px] leading-tight">Your {year} in Haven</span>
          <span className="mt-1 flex items-center gap-1.5 text-[14px] text-white/85">
            Look back on your year <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
      </Link>
      <button
        onClick={() => markSeen(`recap-${year}`)}
        aria-label="Hide the year recap"
        title="Hide (it stays in Settings)"
        className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
