"use client";

import Link from "next/link";
import { useMemo } from "react";
import { dayStart, useDayStart } from "@/lib/day-start";
import { storedFlag } from "@/lib/stored-flag";
import { useEditor } from "../edit-dialog";
import { SongRow } from "../song-row";
import { useSongs } from "../use-songs";
import { type MarkHistoryEntry, useMarkHistory } from "./use-mark-history";

/** Whether the whole history is listed, not only today's. */
const { useFlag: useShowAll, toggle: toggleShowAll } = storedFlag("popn-history-all");

const formatDay = (day: number) =>
  new Date(day).toLocaleDateString("ja-JP", {
    year: new Date(day).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  });

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString("ja-JP", { hour: "numeric", minute: "2-digit" });

const chip = (active: boolean) =>
  `rounded-full border px-2.5 py-0.5 text-sm transition-colors ${
    active
      ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
      : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
  }`;

export function HistoryView() {
  const { songs, error: songsError, allTags, saveEdit, toggleTag, tagError } = useSongs();
  const showAll = useShowAll();
  const today = useDayStart();
  const { signedOut, entries, hasMore, more, error } = useMarkHistory(showAll ? null : today);
  const editor = useEditor(songs ?? [], allTags, saveEdit);

  const byId = useMemo(() => new Map(songs?.map((s) => [s.chartId, s])), [songs]);
  // By day, newest first.
  const days = useMemo(() => {
    const m = new Map<number, MarkHistoryEntry[]>();
    for (const e of entries ?? []) {
      const day = dayStart(Date.parse(e.created_at));
      const list = m.get(day);
      if (list) list.push(e);
      else m.set(day, [e]);
    }
    return [...m.entries()];
  }, [entries]);

  if (signedOut)
    return (
      <p className="text-sm text-neutral-500">
        <Link href="/login" className="underline underline-offset-4">
          ログイン
        </Link>
        するとマークの履歴が表示されます
      </p>
    );
  if (songsError)
    return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {songsError}</p>;

  return (
    <>
      <div className="mb-4 flex gap-1.5" role="group" aria-label="期間">
        <button
          type="button"
          className={chip(!showAll)}
          aria-pressed={!showAll}
          onClick={() => showAll && toggleShowAll()}
        >
          本日のみ
        </button>
        <button
          type="button"
          className={chip(showAll)}
          aria-pressed={showAll}
          onClick={() => !showAll && toggleShowAll()}
        >
          すべて
        </button>
      </div>
      {tagError && (
        <p className="mb-2 text-sm text-red-600">タグの保存に失敗しました: {tagError}</p>
      )}
      {error && <p className="mb-2 text-sm text-red-600">履歴の読み込みに失敗しました: {error}</p>}

      {!songs || !entries ? (
        !error && <p className="text-sm text-neutral-500">読み込み中…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {showAll ? "まだ履歴がありません" : "本日の履歴はまだありません"}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {days.map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-1 text-sm font-semibold">{formatDay(day)}</h2>
              <ul className="flex flex-col gap-1">
                {list.map((e) => {
                  const song = byId.get(e.chart_id);
                  // The chart is no longer in the song data.
                  if (!song) return null;
                  return (
                    <SongRow
                      key={e.id}
                      song={song}
                      marked={e.marked}
                      canMark={false}
                      onToggleTag={toggleTag}
                      onEdit={editor.open}
                      note={
                        <>
                          <span
                            className={
                              e.marked
                                ? "font-semibold text-sky-600 dark:text-sky-400"
                                : "font-semibold text-neutral-500"
                            }
                          >
                            {e.marked ? "マーク" : "マーク解除"}
                          </span>
                          <span className="ml-2 font-mono text-neutral-500">
                            {formatClock(e.created_at)}
                          </span>
                        </>
                      }
                    />
                  );
                })}
              </ul>
            </section>
          ))}
          {hasMore && (
            <button
              type="button"
              onClick={more}
              className="self-center rounded-md border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
            >
              もっと見る
            </button>
          )}
        </div>
      )}
      {editor.dialog}
    </>
  );
}
