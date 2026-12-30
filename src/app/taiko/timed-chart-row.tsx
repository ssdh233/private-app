import { type ComponentProps, type ReactNode, useState } from "react";
import { ChartRow } from "./chart-row";
import { chartKey, shownTitle } from "./group";
import { SongDetail } from "./record-detail";
import { SongTimer } from "./song-timer";
import type { usePlayTimes } from "./use-play-times";

/** A ChartRow with the timer of its chart; one with results opens to show them. */
export function TimedChartRow({
  playTimes,
  onChanged,
  below,
  ...row
}: Omit<ComponentProps<typeof ChartRow>, "children" | "open" | "onToggle" | "detail"> & {
  playTimes: ReturnType<typeof usePlayTimes>;
  /** After a result was corrected or deleted. */
  onChanged: () => Promise<void>;
  /** Always shown below the row, before the opened results. */
  below?: ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { results } = row;
  const { title, ura } = row.chart;
  const difficulty = ura ? "おに（裏）" : "おに";
  const open = results?.find((r) => r.id === openId);
  return (
    <ChartRow
      {...row}
      open={!!open}
      onToggle={results ? () => setOpenId(open ? null : results[0].id) : undefined}
      detail={
        <>
          {below}
          {results && open && <SongDetail group={results} open={open} onOpen={setOpenId} onChanged={onChanged} />}
        </>
      }
    >
      <SongTimer chart={chartKey(title, difficulty)} title={shownTitle({ title, difficulty })} playTimes={playTimes} />
    </ChartRow>
  );
}
