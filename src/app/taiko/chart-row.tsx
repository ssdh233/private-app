import { Fragment, type ReactNode } from "react";
import { kaLabel } from "./group";
import { type Chart, omoteLabel } from "./songs";
import type { TaikoRecord } from "./use-taiko";

/** best: null = not played yet, undefined = not known. note: shown after the title; tier: how hard it is to 全良. */
export function ChartRow({
  chart: c,
  best,
  color = "",
  note,
  tier,
  children,
  after,
  open = false,
  onToggle,
  detail,
}: {
  chart: Chart;
  best: TaikoRecord | null | undefined;
  /** Of the title and the best result: kaColor. */
  color?: string;
  note?: string;
  tier?: string | null;
  /** Before the best result. */
  children?: ReactNode;
  /** After the best result. */
  after?: ReactNode;
  open?: boolean;
  /** Pressing the row; without it, it cannot be opened. */
  onToggle?: () => void;
  /** Below the row. */
  detail?: ReactNode;
}) {
  const main = (
    <>
      <span className="w-8 shrink-0 tabular-nums">★{c.level}</span>
      <span className="min-w-0 flex-1">
        <span className={`block font-semibold ${color}`}>
          {c.title}
          {c.ura && "（裏）"}
          {note && <span className="ml-1 text-xs font-normal text-neutral-500">{note}</span>}
        </span>
        <span className="text-xs text-neutral-500">
          {[
            c.genre,
            c.ura && omoteLabel(c.title, "おに（裏）"),
            `BPM ${c.bpmText}`,
            c.dlc && "DLC",
            c.pass && "サブスク",
            c.hidden && "隠し曲",
            c.deleted && "削除曲",
            tier,
          ]
            .filter(Boolean)
            .map((part, i) => (
              // Lines break between the parts only.
              <Fragment key={i}>
                {i > 0 && "・"}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
        </span>
      </span>
    </>
  );
  const mainClass = "flex min-w-0 flex-1 items-baseline gap-3 px-1 py-2 text-left";
  return (
    <li className="text-sm">
      <div className="flex items-baseline gap-3 pr-1">
        {onToggle ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={onToggle}
            className={`${mainClass} hover:bg-neutral-100 dark:hover:bg-neutral-900`}
          >
            {main}
          </button>
        ) : (
          <div className={mainClass}>{main}</div>
        )}
        {children}
        {best !== undefined && (
          // Opens it like the rest of the row, for the pointer only.
          <span
            onClick={onToggle}
            className={`min-w-14 shrink-0 self-center py-2 text-right ${onToggle ? "cursor-pointer" : ""} font-semibold tabular-nums ${best ? color : "text-neutral-500"}`}
          >
            {best ? kaLabel(best) : "-"}
          </span>
        )}
        {after}
      </div>
      {detail}
    </li>
  );
}
