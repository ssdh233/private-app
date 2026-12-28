import { type ComponentProps, useState } from "react";
import { ChartRow } from "./chart-row";
import { chartKey, kaColor, shownTitle } from "./group";
import { SongDetail } from "./record-detail";
import { SongTimer } from "./song-timer";
import type { usePlayTimes } from "./use-play-times";
import type { TaikoRecord } from "./use-taiko";

/** A ChartRow with the timer of its chart; one with results opens to show them. */
export function TimedChartRow({
  playTimes,
  results,
  onChanged,
  ...row
}: Omit<ComponentProps<typeof ChartRow>, "children" | "color" | "open" | "onToggle" | "detail"> & {
  playTimes: ReturnType<typeof usePlayTimes>;
  /** Every result of the chart, best first. */
  results: TaikoRecord[] | undefined;
  /** After a result was corrected or deleted. */
  onChanged: () => Promise<void>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { title, ura } = row.chart;
  const difficulty = ura ? "おに（裏）" : "おに";
  const open = results?.find((r) => r.id === openId);
  return (
    <ChartRow
      {...row}
      color={results && kaColor(results)}
      open={!!open}
      onToggle={results && (() => setOpenId(open ? null : results[0].id))}
      detail={
        results && open && <SongDetail group={results} open={open} onOpen={setOpenId} onChanged={onChanged} />
      }
    >
      <SongTimer chart={chartKey(title, difficulty)} title={shownTitle({ title, difficulty })} playTimes={playTimes} />
    </ChartRow>
  );
}
