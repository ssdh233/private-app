"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { songLevel } from "./songs";
import { useTimersShown } from "./timer-toggle";
import { elapsedAt, type PlayTime, todayAt, usePlayTimes, ZERO } from "./use-play-times";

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

const LONG_PRESS_MS = 500;

/** The play time of one chart: press to start or stop it, long to correct it. */
export function SongTimer({
  chart,
  title,
  playTimes: { times, start, stop, set },
  always = false,
}: {
  /** By chartKey. */
  chart: string;
  title: string;
  playTimes: ReturnType<typeof usePlayTimes>;
  /** Also while the timers are hidden. */
  always?: boolean;
}) {
  const shown = useTimersShown();
  const pressing = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The press that ends now was a long one: its click does nothing more. */
  const wasLong = useRef(false);
  const release = () => clearTimeout(pressing.current);
  useEffect(() => () => clearTimeout(pressing.current), []);
  if (!times || !(shown || always)) return null;
  const time = times.get(chart) ?? ZERO;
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
    <button
      type="button"
      onPointerDown={(e) => {
        wasLong.current = false;
        if (e.button !== 0) return;
        release();
        pressing.current = setTimeout(() => {
          wasLong.current = true;
          edit();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release} // scrolling
      onContextMenu={(e) => e.preventDefault()} // a long press on a phone
      onClick={(e) => {
        // detail 0: from the keyboard, without any press before it.
        if (wasLong.current && e.detail > 0) return;
        if (running) stop(chart);
        else start(chart);
      }}
      title="長押しで時間を変更"
      aria-label={`「${title}」のタイマーを${running ? "ストップ" : "スタート"}（長押しで時間を変更）`}
      className={`flex h-8 shrink-0 touch-manipulation items-center gap-1.5 self-center rounded-full px-3 text-xs tabular-nums select-none [-webkit-touch-callout:none] ${
        running
          ? "bg-[#257de0] font-semibold text-white hover:opacity-90 dark:bg-[#338ced]"
          : time.elapsed > 0
            ? "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            : "text-neutral-400 hover:bg-neutral-100 dark:text-neutral-600 dark:hover:bg-neutral-900"
      }`}
    >
      <svg viewBox="0 0 12 12" className="size-2.5 fill-current" aria-hidden="true">
        {running ? <rect x="1" y="1" width="10" height="10" rx="1" /> : <path d="M2 0.5 11 6 2 11.5Z" />}
      </svg>
      <Time time={time} />
    </button>
  );
}

/** The total; while running, today's part too. */
function Time({ time }: { time: PlayTime }) {
  const running = time.startedAt !== null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  if (!running) return format(elapsedAt(time, now));
  // Two lines, so that the pill stays narrow on a phone.
  return (
    <span className="grid grid-cols-[auto_auto] gap-x-1.5 text-[11px] leading-3.5">
      <span className="font-normal">今日</span>
      <span className="text-right">{format(todayAt(time, now))}</span>
      <span className="font-normal">合計</span>
      <span className="text-right">{format(elapsedAt(time, now))}</span>
    </span>
  );
}

/** Whether a chart (by chartKey) is a ★10 one, as far as the song data knows. */
function isTen(chart: string) {
  const cut = chart.lastIndexOf("|");
  return songLevel(chart.slice(0, cut), chart.slice(cut + 1)) === 10;
}

/**
 * For the header: the play time of all songs together, today's and, where there is room, in total. Both also of ★10
 * alone, to play some every day. Hidden along with the timers.
 */
export function TotalTimes() {
  const { times } = usePlayTimes();
  const shown = useTimersShown();
  const [now, setNow] = useState(() => Date.now());

  // Also while nothing runs: at 5:00 today's time starts over.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const tens = useMemo(() => [...(times ?? [])].filter(([chart]) => isTen(chart)), [times]);

  if (!times || !shown) return null;
  const all = [...times];
  const sum = (at: typeof elapsedAt, of = all) => format(of.reduce((ms, [, t]) => ms + at(t, now), 0));
  const number = "font-semibold text-neutral-900 tabular-nums dark:text-neutral-100";
  return (
    <p className="mx-auto flex shrink-0 gap-x-4 text-[11px] text-neutral-500 sm:text-xs">
      <span className="whitespace-nowrap">
        今日 <span className={number}>{sum(todayAt)}</span> （★10 <span className={number}>{sum(todayAt, tens)}</span>）
      </span>
      <span className="hidden whitespace-nowrap sm:inline">
        合計 <span className={number}>{sum(elapsedAt)}</span> （★10 <span className={number}>{sum(elapsedAt, tens)}</span>）
      </span>
    </p>
  );
}
