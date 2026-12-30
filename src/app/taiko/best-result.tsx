import { kaColor, sameCounts, sameLabel } from "./group";
import type { TaikoRecord } from "./use-taiko";

/** The best result of a chart at the end of its row, the same on every page: "7*2" = 7 可, reached twice. */
export function BestResult({
  results,
  onClick,
}: {
  /** Every result of the chart, best first; null = not played yet. */
  results: TaikoRecord[] | null;
  /** Opens the row like the rest of it, for the pointer only. */
  onClick?: () => void;
}) {
  return (
    <span
      onClick={onClick}
      className={`min-w-14 shrink-0 self-center py-2 text-right text-sm font-semibold tabular-nums ${onClick ? "cursor-pointer" : ""} ${results ? kaColor(results) : "text-neutral-500"}`}
    >
      {results ? sameLabel(sameCounts(results)[0]) : "-"}
    </span>
  );
}
