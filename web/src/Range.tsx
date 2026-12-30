import type { Share } from "./engine/network";
import { percent } from "./words";

const at = (n: number) => `${n * 100}%`;

function Line({ share, kind }: { share: Share; kind: "now" | "before" }) {
  return (
    <span className={`line ${kind}`} aria-hidden="true">
      <i className="reach" style={{ left: at(share.low), width: at(share.high - share.low) }} />
      <i className="point" style={{ left: at(share.hits / share.total) }} />
    </span>
  );
}

/** How many texts had a violation, and how far that could be from the truth. */
export function Range({ now, before }: { now: Share | null; before: Share | null }) {
  if (!now) return <span className="quiet">No texts</span>;
  return (
    <span className="range">
      <span className="plot">
        <Line share={now} kind="now" />
        {before && <Line share={before} kind="before" />}
      </span>
      <span className="figures">
        {now.hits} of {now.total}
        <span className="quiet">
          {" "}
          {percent(now.low)} to {percent(now.high)}
        </span>
      </span>
    </span>
  );
}
