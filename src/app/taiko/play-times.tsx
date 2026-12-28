"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { HEADER_SLOT } from "@/components/header";
import { shownTitle } from "./group";
import { SongTimer } from "./song-timer";
import { songTitle } from "./songs";
import { PlayTimesContext, usePlayTimes, usePlayTimesState } from "./use-play-times";

/** Around every page of /taiko: they share the play times, and the timer that runs is always in the header. */
export function PlayTimes({ children }: { children: ReactNode }) {
  return (
    <PlayTimesContext value={usePlayTimesState()}>
      {children}
      <RunningTimer />
    </PlayTimesContext>
  );
}

/** The timer that runs, so that it is not forgotten: also while the timers are hidden. */
function RunningTimer() {
  const playTimes = usePlayTimes();
  // Never on the server: there are no times yet.
  const running = [...(playTimes.times ?? [])]
    .filter(([, t]) => t.startedAt !== null)
    .sort(([, a], [, b]) => b.startedAt! - a.startedAt!)[0];
  const slot = running && document.getElementById(HEADER_SLOT);
  if (!slot) return null;

  const [chart] = running;
  const cut = chart.lastIndexOf("|");
  const [key, difficulty] = [chart.slice(0, cut), chart.slice(cut + 1)];
  const title = shownTitle({ title: songTitle(key) ?? key, difficulty });
  return createPortal(
    <>
      <SongTimer key={chart} chart={chart} title={title} playTimes={playTimes} always />
      <span title={title} className="min-w-0 truncate text-sm">
        {title}
      </span>
    </>,
    slot,
  );
}
