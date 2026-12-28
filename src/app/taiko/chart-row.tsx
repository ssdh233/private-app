import { Fragment, type ReactNode } from "react";
import { kaColor, kaLabel } from "./group";
import { type Chart, omoteLabel } from "./songs";
import type { TaikoRecord } from "./use-taiko";

/** best: null = not played yet, undefined = not known. note: shown after the title; tier: how hard it is to 全良. */
export function ChartRow({
  chart: c,
  best,
  note,
  tier,
  children,
  after,
}: {
  chart: Chart;
  best: TaikoRecord | null | undefined;
  note?: string;
  tier?: string | null;
  /** Before the best result. */
  children?: ReactNode;
  /** After the best result. */
  after?: ReactNode;
}) {
  return (
    <li className="flex items-baseline gap-3 px-1 py-2 text-sm">
      <span className="w-8 shrink-0 tabular-nums">★{c.level}</span>
      <span className="min-w-0 flex-1">
        <span className={`block font-semibold ${best ? kaColor(best) : ""}`}>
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
      {children}
      {best !== undefined && (
        <span className={`min-w-14 shrink-0 self-center text-right font-semibold tabular-nums ${best ? kaColor(best) : "text-neutral-500"}`}>
          {best ? kaLabel(best) : "-"}
        </span>
      )}
      {after}
    </li>
  );
}
