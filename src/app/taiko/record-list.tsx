"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime } from "./format-time";
import { chartKey, kaColor, sameCounts, sameLabel, shownTitle } from "./group";
import { SongDetail } from "./record-detail";
import { SongTimer } from "./song-timer";
import { chartOf, omoteLabel, songBpm, songLevel } from "./songs";
import { storedFlag } from "./stored-flag";
import { SignInPrompt } from "./taiko-nav";
import { useDayStart, usePlayTimes } from "./use-play-times";
import { useRecordPages } from "./use-record-pages";
import { zenryoLabel } from "./zenryo/tables";

/** Whether only the songs played today are listed. */
const { useFlag: useOnlyToday, toggle: toggleOnlyToday } = storedFlag("taiko-only-today");

export function RecordList() {
  const { signedOut, groups, hasMore, error, reload, more } = useRecordPages();
  const playTimes = usePlayTimes();
  /** The result shown in detail; its song is the one that is open. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** Below the last song: coming near it loads more. */
  const end = useRef<HTMLDivElement>(null);
  const count = groups?.length;
  const onlyToday = useOnlyToday();
  const today = useDayStart();
  const shown = onlyToday ? groups?.filter((g) => g.some((r) => Date.parse(r.played_at) >= today)) : groups;
  // The song played last comes first: after one that was not played today, no other was.
  const moreToShow = hasMore && shown?.length === count;

  // Again after each page: the end may still be in view then.
  useEffect(() => {
    if (!end.current || !moreToShow || error) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && more(), {
      rootMargin: "600px",
    });
    io.observe(end.current);
    return () => io.disconnect();
  }, [count, moreToShow, error, more]);

  if (signedOut) return <SignInPrompt />;
  if (error && !groups) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!groups || !shown) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!groups.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;

  return (
    <>
      {playTimes.error && <p className="mb-2 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>}
      <div className="mb-2 flex items-center">
        <button
          type="button"
          aria-pressed={onlyToday}
          onClick={toggleOnlyToday}
          className={`ml-auto shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${
            onlyToday
              ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
              : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          }`}
        >
          今日のみ
        </button>
      </div>
      {!shown.length && <p className="text-sm text-neutral-500">今日の記録はまだありません</p>}
      <ul
        hidden={!shown.length}
        className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
      >
        {shown.map((group) => {
          const best = group[0];
          const open = group.find((r) => r.id === openId);
          const level = best.level ?? songLevel(best.title, best.difficulty);
          const bpm = songBpm(best.title);
          return (
            <li key={best.id}>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={!!open}
                  onClick={() => setOpenId(open ? null : best.id)}
                  className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 px-1 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <span className={`min-w-0 flex-1 truncate font-semibold ${kaColor(group)}`}>{shownTitle(best)}</span>
                  <span className="w-full text-xs text-neutral-500">
                    {[
                      best.genre,
                      // Nearly everything is played on おに, so only the others are named.
                      `${best.difficulty === "おに" ? "" : (best.difficulty ?? "")}${level ? `★${level}` : ""}`,
                      omoteLabel(best.title, best.difficulty),
                      bpm && `BPM ${bpm}`,
                      zenryoLabel(chartOf(best.title, best.difficulty)),
                      formatTime(best.played_at),
                    ]
                      .filter(Boolean)
                      .join("・")}
                  </span>
                </button>
                <SongTimer
                  chart={chartKey(best.title, best.difficulty)}
                  title={shownTitle(best)}
                  playTimes={playTimes}
                />
                {/* Opens the song like the rest of the row, for the pointer only. */}
                <span
                  onClick={() => setOpenId(open ? null : best.id)}
                  className={`min-w-14 shrink-0 cursor-pointer py-2 pr-1 text-right text-sm font-semibold tabular-nums ${kaColor(group)}`}
                >
                  {sameLabel(sameCounts(group)[0])}
                </span>
              </div>
              {open && (
                <SongDetail group={group} open={open} onOpen={setOpenId} onChanged={reload} />
              )}
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className="py-4 text-center text-sm text-red-600">
          読み込みに失敗しました: {error}
          <button type="button" onClick={hasMore ? more : reload} className="ml-2 underline underline-offset-4">
            再試行
          </button>
        </p>
      ) : (
        moreToShow && (
          <div ref={end} className="py-4 text-center text-sm text-neutral-500">
            読み込み中…
          </div>
        )
      )}
    </>
  );
}
