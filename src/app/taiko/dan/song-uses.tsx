import type { Course } from "./courses";
import { type Pass, songConditions } from "./judge";
import { BADGE, LABEL, TEXT } from "./pass-style";

/** A course with the song, the place of the song in it from 0, and the pass that the song reaches alone. */
export type SongUse = { course: Course; index: number; pass: Pass };

/** Below a song: the courses it is in, with what they ask of it. */
export function SongUses({ uses }: { uses: SongUse[] }) {
  return (
    <ul className="flex flex-col gap-1 pr-1 pb-2 pl-12 text-xs tabular-nums">
      {uses.map(({ course, index, pass }) => (
        <li key={course.name} className="flex flex-wrap items-baseline gap-x-3">
          <span className={pass ? `font-semibold ${TEXT[pass]}` : ""}>
            {course.name} {index + 1}曲目
          </span>
          {songConditions(course, index).map(({ key, label, unit, red, gold, total }) => (
            <span key={key} className="text-neutral-500">
              {total && "合計"}
              {label} <span className={TEXT.red}>{red ?? "?"}</span> / <span className={TEXT.gold}>{gold ?? "?"}</span>
              {unit}
            </span>
          ))}
          {pass && <span className={`rounded border px-1 ${BADGE[pass]}`}>{LABEL[pass]}</span>}
        </li>
      ))}
    </ul>
  );
}
