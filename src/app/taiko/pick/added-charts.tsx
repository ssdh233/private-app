"use client";

import { type ReactNode, useState } from "react";
import { shownTitle, titleKey } from "../group";
import { type Chart, charts } from "../songs";

const KEY = "taiko-added-charts";
/** Found charts shown at once. */
const MAX_FOUND = 10;

const byId = new Map(charts.map((c) => [c.id, c]));

/** Titles are searched without full/half width, case, spaces and katakana/hiragana. */
const loose = (text: string) =>
  titleKey(text).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const searchable = charts.map((chart) => ({ chart, text: loose(chart.title) }));

/** Charts whose title contains the query; titles that start with it first. */
function findCharts(query: string) {
  const q = loose(query);
  if (!q) return [];
  return searchable
    .filter(({ text }) => text.includes(q))
    .sort((a, b) => Number(!a.text.startsWith(q)) - Number(!b.text.startsWith(q)))
    .map(({ chart }) => chart);
}

/** Charts that no longer exist are dropped. */
function load(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => byId.has(id)) : [];
  } catch {
    return [];
  }
}

function save(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Storage is full or blocked: the charts are only not there next time.
  }
}

/**
 * Charts searched and added by hand, newest first. Apart from the random pick, so that picking again keeps them; what is
 * included in that pick does not matter here. Only in the browser.
 */
export function AddedCharts({ renderRow }: { renderRow: (chart: Chart, after: ReactNode) => ReactNode }) {
  const [ids, setIds] = useState(load);
  const [query, setQuery] = useState("");
  const found = findCharts(query);

  const update = (next: string[]) => {
    setIds(next);
    save(next);
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-base font-semibold">曲を追加</h2>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="曲名で検索"
        aria-label="追加する曲を検索"
        className="w-full rounded-md border border-neutral-300 bg-transparent px-3 py-1.5 text-sm dark:border-neutral-700"
      />
      {query.trim() && (
        <div className="mt-1 rounded-md border border-neutral-300 py-1 text-sm dark:border-neutral-700">
          {found.length === 0 && <p className="px-3 py-1.5 text-neutral-500">該当する曲がありません</p>}
          <ul aria-label="検索結果">
            {found.slice(0, MAX_FOUND).map((c) => {
              const added = ids.includes(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={added}
                    onClick={() => {
                      update([c.id, ...ids]);
                      setQuery("");
                    }}
                    className="flex w-full items-baseline gap-3 px-3 py-1.5 text-left enabled:hover:bg-neutral-100 disabled:opacity-50 dark:enabled:hover:bg-neutral-900"
                  >
                    <span className="w-8 shrink-0 tabular-nums">★{c.level}</span>
                    <span className="min-w-0 flex-1">
                      {shownTitle({ title: c.title, difficulty: c.ura ? "おに（裏）" : "おに" })}
                    </span>
                    <span className="shrink-0 text-xs text-neutral-500">{added ? "追加済み" : c.genre}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {found.length > MAX_FOUND && (
            <p className="px-3 py-1.5 text-xs text-neutral-500">ほか {found.length - MAX_FOUND} 譜面</p>
          )}
        </div>
      )}
      {ids.length > 0 && (
        <ul aria-label="追加した曲" className="mt-2 divide-y divide-neutral-200 dark:divide-neutral-800">
          {ids.map((id) => {
            const c = byId.get(id)!;
            return renderRow(
              c,
              <button
                type="button"
                aria-label={`「${c.title}${c.ura ? "（裏）" : ""}」を外す`}
                onClick={() => update(ids.filter((x) => x !== id))}
                className="-mr-1 shrink-0 self-center rounded px-2 py-1 text-lg leading-none text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                ×
              </button>,
            );
          })}
        </ul>
      )}
    </section>
  );
}
