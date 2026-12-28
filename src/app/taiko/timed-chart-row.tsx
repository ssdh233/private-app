import type { ComponentProps } from "react";
import { ChartRow } from "./chart-row";
import { chartKey, shownTitle } from "./group";
import { SongTimer } from "./song-timer";
import type { usePlayTimes } from "./use-play-times";

/** A ChartRow with the timer of its chart. */
export function TimedChartRow({
  playTimes,
  ...row
}: Omit<ComponentProps<typeof ChartRow>, "children"> & { playTimes: ReturnType<typeof usePlayTimes> }) {
  const { title, ura } = row.chart;
  const difficulty = ura ? "おに（裏）" : "おに";
  return (
    <ChartRow {...row}>
      <SongTimer chart={chartKey(title, difficulty)} title={shownTitle({ title, difficulty })} playTimes={playTimes} />
    </ChartRow>
  );
}
