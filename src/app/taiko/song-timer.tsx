"use client";

import { useEffect, useState } from "react";
import { useTimersShown } from "./timer-toggle";
import { elapsedAt, type PlayTime, type usePlayTimes } from "./use-play-times";

/** "3:05", or "1:03:05" from one hour. */
function format(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Milliseconds of "5" (minutes), "5:30" or "1:05:30"; null = none of these. */
function parse(text: string) {
  const t = text.normalize("NFKC").trim();
  if (!/^\d{1,4}(:[0-5]?\d){0,2}$/.test(t)) return null;
  const parts = t.split(":").map(Number);
  if (parts.length === 1) parts.push(0);
  return parts.reduce((sum, n) => sum * 60 + n, 0) * 1000;
}

/** The play time of one chart: start and stop it, or press the time to correct it. */
export function SongTimer({
  chart,
  title,
  playTimes: { times, start, stop, set },
}: {
  /** By chartKey. */
  chart: string;
  title: string;
  playTimes: ReturnType<typeof usePlayTimes>;
}) {
  const shown = useTimersShown();
  if (!times || !shown) return null;
  const time = times.get(chart) ?? { elapsed: 0, startedAt: null };
  const running = time.startedAt !== null;

  const edit = () => {
    const text = window.prompt(
      `「${title}」のプレイ時間（分、または 分:秒）`,
      format(elapsedAt(time, Date.now())),
    );
    if (text === null) return;
    const ms = parse(text);
    if (ms === null) window.alert("「5」や「5:30」のように入力してください");
    else set(chart, ms);
  };

  return (
    // One pill: loud while running, faint without any time.
    <span
      className={`flex h-8 shrink-0 items-center self-center rounded-full text-xs ${
        running
          ? "bg-[#257de0] font-semibold text-white dark:bg-[#338ced]"
          : time.elapsed > 0
            ? "bg-neutral-100 text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
            : "text-neutral-400 hover:bg-neutral-100 dark:text-neutral-600 dark:hover:bg-neutral-900"
      }`}
    >
      <button
        type="button"
        onClick={() => (running ? stop(chart) : start(chart))}
        aria-label={`「${title}」のタイマーを${running ? "ストップ" : "スタート"}`}
        className="flex h-full items-center rounded-l-full pr-1 pl-3 hover:opacity-60"
      >
        <svg viewBox="0 0 12 12" className="size-2.5 fill-current" aria-hidden="true">
          {running ? <rect x="1" y="1" width="10" height="10" rx="1" /> : <path d="M2 0.5 11 6 2 11.5Z" />}
        </svg>
      </button>
      <button
        type="button"
        onClick={edit}
        title="プレイ時間を変更"
        aria-label={`「${title}」のプレイ時間を変更`}
        className="h-full rounded-r-full pr-3 pl-0.5 tabular-nums hover:opacity-60"
      >
        <Time time={time} />
      </button>
    </span>
  );
}

function Time({ time }: { time: PlayTime }) {
  const running = time.startedAt !== null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  return format(elapsedAt(time, now));
}
