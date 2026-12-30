"use client";

import { useMemo, useState } from "react";
import { storedFlag } from "../stored-flag";
import { TimedChartRow } from "../timed-chart-row";
import { useBest } from "../use-best";
import { usePlayTimes } from "../use-play-times";
import { type Course, type CourseSong, RANKS } from "./courses";
import { type Cell, courseRows, judge, judgeSong, type Pass, type Row } from "./judge";

const TEXT = { gold: "text-yellow-600 dark:text-yellow-400", red: "text-red-600 dark:text-red-500" };
const BADGE = { gold: "border-yellow-400 bg-yellow-400 text-neutral-900", red: "border-red-600 bg-red-600 text-white" };
const BORDER = { gold: "border-yellow-400", red: "border-red-600" };
const LABEL = { gold: "金合格", red: "赤合格" };

/** Whether every song is in the game. */
const isComplete = (course: Course) => course.songs.every((s) => s.chart);

/** Little to judge: no song in the game, or not all of them and no limit of 可 for each. */
const isMinor = (course: Course) =>
  course.songs.every((s) => !s.chart) ||
  (course.songs.some((s) => !s.chart) && !course.songKa);

/** Whether the minor courses and the songs not in the game are listed too. */
const { useFlag: useMissingShown, toggle: toggleMissing } = storedFlag("taiko-dan-minor-shown");

export function DanView() {
  const [selected, setSelected] = useState(RANKS[0]);
  const { signedOut, error, reload, resultsOf } = useBest();
  const playTimes = usePlayTimes();
  const missingShown = useMissingShown();
  const minorCount = selected.courses.filter(isMinor).length;
  const judged = useMemo(
    () =>
      selected.courses.map((course) => {
        const results = resultsOf && course.songs.map((s) => (s.chart ? resultsOf(s.chart) : null));
        return {
          course,
          // undefined while the results are not known.
          result: results && judge(course, results),
          songPasses: course.songs.map((_, i) => (results ? judgeSong(course, i, results[i]) : null)),
        };
      }),
    [selected, resultsOf],
  );
  const count = (pass: Pass) => judged.filter((j) => j.result?.pass === pass && isComplete(j.course)).length;
  /** Each song in the game that has conditions of its own, once per course. */
  const songPasses = judged
    .filter((j) => j.course.songKa)
    .flatMap((j) => j.songPasses.filter((_, i) => j.course.songs[i].chart));
  const complete = selected.courses.filter(isComplete).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="段位">
        {RANKS.map((r) => (
          <button
            key={r.rank}
            type="button"
            aria-pressed={r === selected}
            onClick={() => setSelected(r)}
            className={`rounded-full border px-2.5 py-0.5 text-sm transition-colors ${
              r === selected
                ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
            }`}
          >
            {r.rank}
          </button>
        ))}
      </div>
      <h2 className="text-base font-semibold">歴代{selected.rank}</h2>
      <p className="text-sm tabular-nums text-neutral-500">
        段位: {resultsOf && <PassCounts gold={count("gold")} red={count("red")} />}全曲収録の {complete} 段位（全 {selected.courses.length} 段位）
      </p>
      {songPasses.length > 0 && (
        <p className="text-sm tabular-nums text-neutral-500">
          単曲:{" "}
          {resultsOf && (
            <PassCounts
              gold={songPasses.filter((p) => p === "gold").length}
              red={songPasses.filter((p) => p === "red").length}
            />
          )}
          {songPasses.length} 曲
        </p>
      )}
      <p className="mt-1 mb-4 text-xs text-neutral-500">
        段位は、各曲の自分のリザルトを1つずつ組み合わせたときの理論値での合否です。魂ゲージの条件は含みません。未収録曲のある段位は、残りの曲だけで判定して枠だけの印にしています。単曲は、収録曲を1曲ずつ判定しています。可の条件が3曲合計の段位では、その3分の1（小数点以下切り捨て）を1曲の条件にしています。3曲そろった段位の合否は、元の合計の条件のままです。
      </p>
      {complete < selected.courses.length && (
        <button
          type="button"
          aria-pressed={missingShown}
          onClick={toggleMissing}
          className={`mb-4 rounded-full border px-2.5 py-0.5 text-sm tabular-nums transition-colors ${
            missingShown
              ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
              : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          }`}
        >
          {minorCount > 0 ? `未収録の曲と段位（${minorCount}）も表示` : "未収録の曲も表示"}
        </button>
      )}
      {signedOut && <p className="mb-4 text-sm text-neutral-500">ログインすると合否とベストリザルトが表示されます</p>}
      {error && <p className="mb-4 text-sm text-red-600">記録の読み込みに失敗しました: {error}</p>}
      {playTimes.error && <p className="mb-4 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>}
      <div className="flex flex-col gap-8">
        {judged.filter((j) => missingShown || !isMinor(j.course)).map(({ course, result, songPasses }) => {
          const pass = result?.pass ?? null;
          return (
            <section key={course.name} aria-label={course.name}>
              <h3
                className={`flex items-baseline gap-2 border-b-2 pb-1 font-semibold ${pass && isComplete(course) ? BORDER[pass] : "border-neutral-300 dark:border-neutral-700"}`}
              >
                <span className={pass && isComplete(course) ? TEXT[pass] : ""}>{course.name}</span>
                {pass ? (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${isComplete(course) ? BADGE[pass] : `${BORDER[pass]} ${TEXT[pass]}`}`}
                  >
                    {LABEL[pass]}
                    {!isComplete(course) && "（未収録曲を除く）"}
                  </span>
                ) : (
                  <span className="text-xs font-normal text-neutral-500">{status(course, !!result, resultsOf)}</span>
                )}
              </h3>
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {course.songs.map((song) =>
                  song.chart ? (
                    <TimedChartRow
                      key={song.chart.id}
                      chart={song.chart}
                      results={resultsOf?.(song.chart)}
                      onChanged={reload}
                      playTimes={playTimes}
                    />
                  ) : (
                    missingShown && <MissingSong key={song.title} song={song} />
                  ),
                )}
              </ul>
              <ConditionTable
                songPasses={songPasses}
                shown={course.songs.map((s) => missingShown || !!s.chart)}
                rows={result?.rows ?? courseRows(course, [null, null, null])}
              />
            </section>
          );
        })}
      </div>
    </>
  );
}

/** "金合格 1・赤合格 2 / " before the number they are out of. */
function PassCounts({ gold, red }: { gold: number; red: number }) {
  return (
    <>
      <span className={TEXT.gold}>金合格 {gold}</span>・<span className={TEXT.red}>赤合格 {red}</span> /{" "}
    </>
  );
}

/** Why a course has no pass. */
function status(course: Course, known: boolean, resultsOf: ReturnType<typeof useBest>["resultsOf"]) {
  if (course.songs.every((s) => !s.chart)) return "全曲未収録";
  const missing = course.songs.filter((s) => !s.chart).length;
  const result = !known ? "" : course.songs.some((s) => s.chart && !resultsOf?.(s.chart)) ? "未プレイ曲あり" : "不合格";
  return [result, missing > 0 && `未収録${missing}曲`].filter(Boolean).join("・");
}

/** Laid out like a ChartRow. */
function MissingSong({ song }: { song: CourseSong }) {
  return (
    <li className="flex cursor-not-allowed items-baseline gap-3 px-1 py-2 text-sm opacity-40">
      <span className="w-8 shrink-0 tabular-nums">★{song.level}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {song.title}
          {song.ura && "（裏）"}
        </span>
        <span className="text-xs">未収録</span>
      </span>
    </li>
  );
}

/** shown: whether each song has its column; songPasses: what each song reaches alone, the color of its heading. */
function ConditionTable({ rows, shown, songPasses }: { rows: Row[]; shown: boolean[]; songPasses: Pass[] }) {
  return (
    <table className="mt-1 w-full table-fixed text-center text-xs tabular-nums">
      <thead className="text-neutral-500">
        <tr>
          <th className="w-10 font-normal" aria-label="条件" />
          {songPasses.map((pass, i) =>
            shown[i] ? (
              <th key={i} scope="col" className={pass ? `font-semibold ${TEXT[pass]}` : "font-normal"}>
                {i + 1}曲目{pass && ` ${LABEL[pass]}`}
              </th>
            ) : null,
          )}
          <th scope="col" className="font-normal">
            合計
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-t border-neutral-200 align-top dark:border-neutral-800">
            <th scope="row" className="py-1 text-left font-normal text-neutral-500">
              {row.label}
            </th>
            {[...row.songs.filter((_, i) => shown[i]), row.total].map((c, i) => (
              <td key={i} className="py-1">
                <ConditionCell cell={c} unit={row.unit} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The value in the color of the pass it reaches, with the limits of both below. */
function ConditionCell({ cell: c, unit }: { cell: Cell; unit: Row["unit"] }) {
  return (
    <>
      <span className={`block text-sm ${c.pass ? `font-semibold ${TEXT[c.pass]}` : ""}`}>{c.value ?? "-"}</span>
      {c.red !== undefined && (
        <span className="text-neutral-500">
          <span className={TEXT.red}>{c.red ?? "?"}</span> / <span className={TEXT.gold}>{c.gold ?? "?"}</span>
          <span className="inline-block">{unit}</span>
        </span>
      )}
    </>
  );
}
