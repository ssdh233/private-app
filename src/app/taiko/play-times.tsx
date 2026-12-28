"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { HEADER_SLOT } from "@/components/header";
import { shownTitle } from "./group";
import { SongTimer, TotalTimes } from "./song-timer";
import { songTitle } from "./songs";
import { PlayTimesContext, usePlayTimes, usePlayTimesState } from "./use-play-times";

/** Around every page of /taiko: they share the play times, which are in the header with the timer that runs. */
export function PlayTimes({ children }: { children: ReactNode }) {
  return (
    <PlayTimesContext value={usePlayTimesState()}>
      {children}
      <HeaderTimes />
    </PlayTimesContext>
  );
}

/** Next to the section's name; on a phone the totals are below the running timer. */
function HeaderTimes() {
  // Never on the server: there are no times yet.
  const slot = usePlayTimes().times && document.getElementById(HEADER_SLOT);
  if (!slot) return null;
  return createPortal(
    <div className="flex min-w-0 flex-1 flex-col items-center sm:flex-row sm:gap-3">
      <RunningTimer />
      <TotalTimes />
    </div>,
    slot,
  );
}

/** The timer that runs, so that it is not forgotten: also while the timers are hidden. */
function RunningTimer() {
  const playTimes = usePlayTimes();
  const running = [...(playTimes.times ?? [])]
    .filter(([, t]) => t.startedAt !== null)
    .sort(([, a], [, b]) => b.startedAt! - a.startedAt!)[0];
  if (!running) return null;

  const [chart] = running;
  const cut = chart.lastIndexOf("|");
  const [key, difficulty] = [chart.slice(0, cut), chart.slice(cut + 1)];
  const title = shownTitle({ title: songTitle(key) ?? key, difficulty });
  return (
    <div className="flex max-w-full min-w-0 items-center gap-2">
      <SongTimer key={chart} chart={chart} title={title} playTimes={playTimes} always />
      <span title={title} className="min-w-0 truncate text-sm">
        {title}
      </span>
    </div>
  );
}
