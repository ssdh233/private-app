"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMarks } from "./use-marks";

export type Song = {
  chartId: string;
  genre: string;
  title: string;
  bpm: string;
  realBpm: number;
  level: number;
  url: string;
};

export function SongList({ songs }: { songs: Song[] }) {
  const levels = useMemo(
    () => [...new Set(songs.map((s) => s.level))].sort((a, b) => b - a),
    [songs],
  );
  // Empty set = no filter (show all).
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const { signedIn, marked, toggle: toggleMark, error } = useMarks();

  const filtered = useMemo(
    () => (selected.size === 0 ? songs : songs.filter((s) => selected.has(s.level))),
    [songs, selected],
  );

  const toggle = (lv: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(lv)) next.delete(lv);
      else next.add(lv);
      return next;
    });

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
          onClick={() => setSelected(new Set())}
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
        {filtered.map((s) => {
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
                href={s.url}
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
