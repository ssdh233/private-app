"use client";

import { useMemo, useState } from "react";
import { formatTime } from "./format-time";
import { chartKey, groupRecords, kaColor, sameCounts, sameLabel, shownTitle } from "./group";
import { SongDetail } from "./record-detail";
import { SongTimer, TotalTimes } from "./song-timer";
import { chartOf, omoteLabel, songBpm, songLevel } from "./songs";
import { SignInPrompt } from "./taiko-nav";
import { usePlayTimes } from "./use-play-times";
import { useRecords } from "./use-taiko";
import { zenryoLabel } from "./zenryo/tables";

export function RecordList() {
  const { signedOut, records, error, reload } = useRecords();
  const playTimes = usePlayTimes();
  /** The result shown in detail; its song is the one that is open. */
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = useMemo(() => groupRecords(records ?? []), [records]);

  if (signedOut) return <SignInPrompt />;
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!records) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!records.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;

  return (
    <>
      {playTimes.error && <p className="mb-2 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>}
      <TotalTimes playTimes={playTimes} />
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {groups.map((group) => {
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
                  <span className={`min-w-0 flex-1 truncate font-semibold ${kaColor(best)}`}>{shownTitle(best)}</span>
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
                  className={`min-w-14 shrink-0 cursor-pointer py-2 pr-1 text-right text-sm font-semibold tabular-nums ${kaColor(best)}`}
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
    </>
  );
}
