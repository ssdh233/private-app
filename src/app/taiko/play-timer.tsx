"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { elapsedAt, parseTimer, resetTimer, startTimer, stopTimer, subscribeTimer, timerSnapshot } from "./timer";

const BUTTON =
  "rounded-md border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900";

/** Counts the play time of a song; a result that is added gets it. Only the button resets it. */
export function PlayTimer() {
  const timer = parseTimer(useSyncExternalStore(subscribeTimer, timerSnapshot, () => null));
  const running = timer.startedAt !== null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  const seconds = Math.floor(elapsedAt(timer, now) / 1000);
  const two = (n: number) => String(n).padStart(2, "0");

  return (
    // Stays below the site header while scrolling through the form.
    <div className="sticky top-12 z-10 mb-4 flex items-center gap-3 border-b border-neutral-200 bg-white py-2 dark:border-neutral-800 dark:bg-neutral-950">
      <span className="text-sm text-neutral-500">プレイ時間</span>
      <span role="timer" className="text-2xl font-semibold tabular-nums">
        {two(Math.floor(seconds / 60))}:{two(seconds % 60)}
      </span>
      <button type="button" onClick={running ? stopTimer : startTimer} className={BUTTON}>
        {running ? "ストップ" : "スタート"}
      </button>
      <button type="button" onClick={resetTimer} disabled={!running && timer.elapsed === 0} className={BUTTON}>
        リセット
      </button>
    </div>
  );
}
