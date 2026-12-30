import type { ReactNode } from "react";
import type { CourseSong } from "./courses";

/** A song that is not in the game, laid out like a ChartRow. children: below it. */
export function MissingSong({ song, children }: { song: CourseSong; children?: ReactNode }) {
  return (
    <li className="cursor-not-allowed text-sm opacity-40">
      <div className="flex items-baseline gap-3 px-1 py-2">
      <span className="w-8 shrink-0 tabular-nums">★{song.level}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {song.title}
          {song.ura && "（裏）"}
        </span>
        <span className="text-xs">未収録</span>
      </span>
      </div>
      {children}
    </li>
  );
}
