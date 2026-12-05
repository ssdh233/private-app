"use client";

import { useMemo, useState } from "react";

export type Song = {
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

      <p className="mb-2 text-sm text-neutral-500">{filtered.length} 曲</p>

      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {filtered.map((s) => (
          <li key={s.url}>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900"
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
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
