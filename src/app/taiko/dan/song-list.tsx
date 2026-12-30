import { TimedChartRow } from "../timed-chart-row";
import type { useBest } from "../use-best";
import type { usePlayTimes } from "../use-play-times";
import { type Course, type CourseSong, latestRank, songKey } from "./courses";
import { courseRows, type Pass } from "./judge";
import { MissingSong } from "./missing-song";
import { BADGE, LABEL, TEXT } from "./pass-style";

/** A course that has the song, as its song number index. */
type Use = { course: Course; index: number; pass: Pass };

/**
 * Every song of the courses of a rank once, those in the most courses first, with what each course asks of it. A song
 * that moved to another rank in a newer version is only listed there.
 */
export function SongList({
  rank,
  judged,
  missingShown,
  resultsOf,
  onChanged,
  playTimes,
}: {
  rank: string;
  /** songPasses: what each song reaches alone. */
  judged: { course: Course; songPasses: Pass[] }[];
  missingShown: boolean;
  resultsOf: ReturnType<typeof useBest>["resultsOf"];
  onChanged: () => Promise<void>;
  playTimes: ReturnType<typeof usePlayTimes>;
}) {
  const songs = new Map<string, { song: CourseSong; uses: Use[] }>();
  for (const { course, songPasses } of judged)
    course.songs.forEach((song, index) => {
      if ((!song.chart && !missingShown) || latestRank(song) !== rank) return;
      const key = songKey(song);
      const use = { course, index, pass: songPasses[index] };
      const known = songs.get(key);
      if (known) known.uses.push(use);
      else songs.set(key, { song, uses: [use] });
    });
  // The sort keeps the order of the courses, newest first, among songs in as many of them.
  const sorted = [...songs].sort(([, a], [, b]) => b.uses.length - a.uses.length);
  return (
    <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
      {sorted.map(([key, { song, uses }]) =>
        song.chart ? (
          <TimedChartRow
            key={key}
            chart={song.chart}
            results={resultsOf?.(song.chart)}
            onChanged={onChanged}
            playTimes={playTimes}
            below={<Uses uses={uses} />}
          />
        ) : (
          <MissingSong key={key} song={song}>
            <Uses uses={uses} />
          </MissingSong>
        ),
      )}
    </ul>
  );
}

/** Below a song: the courses it is in. */
function Uses({ uses }: { uses: Use[] }) {
  return (
    <ul className="flex flex-col gap-1 pr-1 pb-2 pl-12 text-xs tabular-nums">
      {uses.map(({ course, index, pass }) => (
        <li key={course.name} className="flex flex-wrap items-baseline gap-x-3">
          <span className={pass ? `font-semibold ${TEXT[pass]}` : ""}>
            {course.name} {index + 1}曲目
          </span>
          {courseRows(course, [null, null, null]).map((row) => {
            const own = row.songs[index].red !== undefined;
            const { red, gold } = own ? row.songs[index] : row.total;
            return (
              <span key={row.key} className="text-neutral-500">
                {!own && "合計"}
                {row.label} <span className={TEXT.red}>{red ?? "?"}</span> /{" "}
                <span className={TEXT.gold}>{gold ?? "?"}</span>
                {row.unit}
              </span>
            );
          })}
          {pass && <span className={`rounded border px-1 ${BADGE[pass]}`}>{LABEL[pass]}</span>}
        </li>
      ))}
    </ul>
  );
}
