"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { withBasePath } from "@/lib/base-path";
import { useMarks } from "./use-marks";

const CHART_URL = "https://pop-toriaezu.com/chart/";
/** Rows rendered per step; more are added as you scroll down. */
const PAGE = 200;

export type Song = {
  chartId: string;
  genre: string;
  title: string;
  bpm: string;
  realBpm: number;
  level: number;
};

export function SongList() {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch(withBasePath("/data/popn.json"))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Song[]>;
      })
      .then(setSongs)
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  if (loadError) return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {loadError}</p>;
  if (!songs) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  return <SongListView songs={songs} />;
}

function SongListView({ songs }: { songs: Song[] }) {
  const levels = useMemo(
    () => [...new Set(songs.map((s) => s.level))].sort((a, b) => b - a),
    [songs],
  );
  // Empty set = no filter (show all).
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { signedIn, marked, toggle: toggleMark, error } = useMarks();
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(
    () => (selected.size === 0 ? songs : songs.filter((s) => selected.has(s.level))),
    [songs, selected],
  );

  const visible = filtered.slice(0, limit);

  // Render more rows when the sentinel below the list scrolls into view.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setLimit((n) => n + PAGE);
      },
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const changeFilter = (next: Set<number>) => {
    setSelected(next);
    setLimit(PAGE);
    window.scrollTo({ top: 0 });
  };

  const toggle = (lv: number) => {
    const next = new Set(selected);
    if (next.has(lv)) next.delete(lv);
    else next.add(lv);
    changeFilter(next);
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 font-mono text-sm transition-colors ${
      active
        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    }`;

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="レベル">
        <button
          type="button"
          className={chip(selected.size === 0)}
          aria-pressed={selected.size === 0}
          onClick={() => changeFilter(new Set())}
        >
          ALL
        </button>
        {levels.map((lv) => (
          <button
            key={lv}
            type="button"
            className={chip(selected.has(lv))}
            aria-pressed={selected.has(lv)}
            onClick={() => toggle(lv)}
          >
            {lv}
          </button>
        ))}
      </div>

      {signedIn === false && (
        <p className="mb-2 text-sm text-neutral-500">
          <Link href="/login" className="underline underline-offset-4">
            ログイン
          </Link>
          するとマークを保存できます
        </p>
      )}
      {error && <p className="mb-2 text-sm text-red-600">保存に失敗しました: {error}</p>}

      <p className="mb-2 text-sm text-neutral-500">{filtered.length} 曲</p>

      <ul className="flex flex-col gap-1">
        {visible.map((s) => {
          const isMarked = marked.has(s.chartId);
          return (
            <li
              key={s.chartId}
              className={`flex items-center rounded-lg border-2 ${
                isMarked
                  ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40"
                  : "border-transparent"
              }`}
            >
              <button
                type="button"
                aria-pressed={isMarked}
                disabled={!signedIn}
                onClick={() => toggleMark(s.chartId)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-2 text-left enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-900"
              >
                <span className="w-8 shrink-0 text-center font-mono text-sm font-semibold">
                  {s.level}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{s.title}</span>
                  <span className="block truncate text-xs text-neutral-500">{s.genre}</span>
                </span>
                <span className="shrink-0 text-right font-mono text-sm">
                  <span className="block">{s.realBpm}</span>
                  {s.bpm !== String(s.realBpm) && (
                    <span className="block text-xs text-neutral-500">{s.bpm}</span>
                  )}
                </span>
              </button>
              <a
                href={CHART_URL + encodeURIComponent(s.chartId)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${s.title} の譜面を開く`}
                className="shrink-0 rounded-md p-3 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
              >
                <ExternalLinkIcon />
              </a>
            </li>
          );
        })}
      </ul>
      <div ref={sentinel} aria-hidden="true" />
    </>
  );
}

function ExternalLinkIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
