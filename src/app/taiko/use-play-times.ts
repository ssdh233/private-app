"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "taiko_play_times";

export type PlayTime = {
  /** Milliseconds counted before the current run. */
  elapsed: number;
  /** When the current run started; null = stopped. */
  startedAt: number | null;
  /** The last day (from 5:00) the time was changed, "2026-01-31"; null = not known. */
  day: string | null;
  /** The part of elapsed from that day. */
  dayElapsed: number;
};
type Times = ReadonlyMap<string, PlayTime>;

export const ZERO: PlayTime = { elapsed: 0, startedAt: null, day: null, dayElapsed: 0 };

/** A day starts at 5:00: playing after midnight still counts as the day before. */
const DAY_START_HOUR = 5;

const dayStart = (now: number) => {
  const start = new Date(now);
  if (start.getHours() < DAY_START_HOUR) start.setDate(start.getDate() - 1);
  return start.setHours(DAY_START_HOUR, 0, 0, 0);
};

const dayOf = (now: number) => new Date(dayStart(now)).toLocaleDateString("sv-SE");

export const elapsedAt = ({ elapsed, startedAt }: PlayTime, now: number) =>
  elapsed + (startedAt === null ? 0 : Math.max(0, now - startedAt));

/** The part of elapsedAt from the day of now; of a run over the start of the day, only what comes after it. */
export const todayAt = ({ startedAt, day, dayElapsed }: PlayTime, now: number) =>
  (day === dayOf(now) ? dayElapsed : 0) +
  (startedAt === null ? 0 : Math.max(0, now - Math.max(startedAt, dayStart(now))));

/** When today started; goes on to the next day while the page stays open. */
export function useDayStart() {
  const [start, setStart] = useState(() => dayStart(Date.now()));
  useEffect(() => {
    const id = setInterval(() => setStart(dayStart(Date.now())), 10_000);
    return () => clearInterval(id);
  }, []);
  return start;
}

/** The time with the current run counted in, stopped or going on from now. */
const settled = (time: PlayTime, running: boolean): PlayTime => {
  const now = Date.now();
  return {
    elapsed: elapsedAt(time, now),
    startedAt: running ? now : null,
    day: dayOf(now),
    dayElapsed: todayAt(time, now),
  };
};

export const PlayTimesContext = createContext<ReturnType<typeof usePlayTimesState> | null>(null);

/** Total play time per chart (by chartKey), the same on every part of the page. */
export function usePlayTimes() {
  const playTimes = useContext(PlayTimesContext);
  if (!playTimes) throw new Error("usePlayTimes outside of PlayTimes");
  return playTimes;
}

/** The play times, stored in Supabase. Only while signed in. Once per page, for PlayTimesContext. */
export function usePlayTimesState() {
  const userId = useSession()?.user.id;
  const [state, setState] = useState<{ userId: string; times: Times } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The times as of the last change, also before the next render. */
  const latest = useRef<Times>(new Map());
  /** Counts the changes made here: what was loaded before one is out of date. */
  const changes = useRef(0);
  // Saves run one after another, so the latest one always wins.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(() => {
    const db = supabase;
    if (!db || !userId) return;
    queue.current = queue.current.then(async () => {
      const before = changes.current;
      const { data, error } = await db.from(TABLE).select("chart, elapsed_ms, started_at, day, day_ms");
      if (error) return setError(error.message);
      if (before !== changes.current) return;
      latest.current = new Map(
        data.map((r) => [
          r.chart as string,
          {
            elapsed: Number(r.elapsed_ms),
            startedAt: r.started_at ? Date.parse(r.started_at) : null,
            day: r.day as string | null,
            dayElapsed: Number(r.day_ms),
          },
        ]),
      );
      setState({ userId, times: latest.current });
    });
  }, [userId]);

  // Again when coming back to the page: a timer may have been used on another device.
  useEffect(() => {
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const change = (changed: [string, PlayTime][]) => {
    const db = supabase;
    if (!db || !userId) return;
    changes.current++;
    latest.current = new Map([...latest.current, ...changed]);
    setState({ userId, times: latest.current });
    queue.current = queue.current.then(async () => {
      const { error } = await db.from(TABLE).upsert(
        changed.map(([chart, t]) => ({
          user_id: userId,
          chart,
          elapsed_ms: Math.round(t.elapsed),
          started_at: t.startedAt === null ? null : new Date(t.startedAt).toISOString(),
          day: t.day,
          day_ms: Math.round(t.dayElapsed),
        })),
      );
      setError(error?.message ?? null);
    });
  };

  const timeOf = (chart: string) => latest.current.get(chart) ?? ZERO;

  return {
    /** undefined = signed out or not loaded yet. */
    times: state && state.userId === userId ? state.times : undefined,
    error,
    /** Only one song is played at a time: a timer that still runs is stopped. */
    start: (chart: string) =>
      change([
        ...[...latest.current]
          .filter(([key, t]) => key !== chart && t.startedAt !== null)
          .map(([key, t]): [string, PlayTime] => [key, settled(t, false)]),
        [chart, settled(timeOf(chart), true)],
      ]),
    stop: (chart: string) => change([[chart, settled(timeOf(chart), false)]]),
    /** Replaces the time; a running timer goes on from there. What is added or removed counts as today's. */
    set: (chart: string, elapsed: number) => {
      const time = settled(timeOf(chart), timeOf(chart).startedAt !== null);
      change([[chart, { ...time, elapsed, dayElapsed: Math.max(0, time.dayElapsed + elapsed - time.elapsed) }]]);
    },
  };
}
