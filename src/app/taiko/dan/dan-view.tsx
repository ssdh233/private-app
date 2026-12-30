"use client";

import { useMemo, useState } from "react";
import { storedFlag } from "../stored-flag";
import { TimedChartRow } from "../timed-chart-row";
import { useBest } from "../use-best";
import { usePlayTimes } from "../use-play-times";
import { type Course, type CourseSong, latestRank, RANKS, songKey } from "./courses";
import { judgeSong, type Pass } from "./judge";
import { MissingSong } from "./missing-song";
import { TEXT } from "./pass-style";
import { SongUses } from "./song-uses";

/** Whether the songs not in the game are listed too. */
const { useFlag: useMissingShown, toggle: toggleMissing } = storedFlag("taiko-dan-minor-shown");

/**
 * Every song of the courses of a rank once, those in the most courses first, each with its courses, newest first. A song
 * that moved to another rank in a newer version is only listed there.
 */
function songsOf({ rank, courses }: (typeof RANKS)[number]) {
  const songs = new Map<string, { song: CourseSong; uses: { course: Course; index: number }[] }>();
  for (const course of courses)
    course.songs.forEach((song, index) => {
      if (latestRank(song) !== rank) return;
      const known = songs.get(songKey(song));
      if (known) known.uses.push({ course, index });
      else songs.set(songKey(song), { song, uses: [{ course, index }] });
    });
  // The sort keeps the order of the courses among songs in as many of them.
  return [...songs.values()].sort((a, b) => b.uses.length - a.uses.length);
}

export function DanView() {
  const [selected, setSelected] = useState(RANKS[0]);
  const { signedOut, error, reload, resultsOf } = useBest();
  const playTimes = usePlayTimes();
  const missingShown = useMissingShown();
  const songs = useMemo(
    () =>
      songsOf(selected).map(({ song, uses }) => {
        const results = (song.chart && resultsOf?.(song.chart)) ?? null;
        return { song, uses: uses.map((u) => ({ ...u, pass: judgeSong(u.course, u.index, results) })) };
      }),
    [selected, resultsOf],
  );
  const inGame = songs.filter((s) => s.song.chart);
  const missing = songs.length - inGame.length;
  /** By the newest course of each song. */
  const count = (pass: Pass) => inGame.filter((s) => s.uses[0].pass === pass).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="段位">
        {RANKS.map((r) => (
          <button
            key={r.rank}
            type="button"
            aria-pressed={r === selected}
            onClick={() => setSelected(r)}
            className={chip(r === selected)}
          >
            {r.rank}
          </button>
        ))}
      </div>
      <h2 className="text-base font-semibold">歴代{selected.rank}の課題曲</h2>
      <p className="text-sm tabular-nums text-neutral-500">
        {resultsOf && (
          <>
            <span className={TEXT.gold}>金合格 {count("gold")}</span>・<span className={TEXT.red}>赤合格 {count("red")}</span> /{" "}
          </>
        )}
        {inGame.length} 曲
      </p>
      <p className="mt-1 mb-4 text-xs text-neutral-500">
        自分のリザルトが1曲だけで合格の条件に届くかの判定です（魂ゲージは含みません）。可・不可の条件が3曲合計のものは、その3分の1（小数点以下切り捨て、最低1）を1曲の条件にしています。複数の段位にある曲は、一番新しい段位に載せ、合格数もその条件で数えます。
      </p>
      {missing > 0 && (
        <button type="button" aria-pressed={missingShown} onClick={toggleMissing} className={`mb-4 ${chip(missingShown)}`}>
          未収録の曲も表示（{missing}）
        </button>
      )}
      {signedOut && <p className="mb-4 text-sm text-neutral-500">ログインすると合否とベストリザルトが表示されます</p>}
      {error && <p className="mb-4 text-sm text-red-600">記録の読み込みに失敗しました: {error}</p>}
      {playTimes.error && <p className="mb-4 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>}
      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {(missingShown ? songs : inGame).map(({ song, uses }) =>
          song.chart ? (
            <TimedChartRow
              key={songKey(song)}
              chart={song.chart}
              results={resultsOf?.(song.chart)}
              onChanged={reload}
              playTimes={playTimes}
              below={<SongUses uses={uses} />}
            />
          ) : (
            <MissingSong key={songKey(song)} song={song}>
              <SongUses uses={uses} />
            </MissingSong>
          ),
        )}
      </ul>
    </>
  );
}

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-0.5 text-sm tabular-nums transition-colors ${
    on
      ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
      : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
  }`;
