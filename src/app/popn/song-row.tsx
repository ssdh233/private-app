import type { Song } from "./use-songs";

const CHART_URL = "https://pop-toriaezu.com/chart/";
const DIFFICULTY_COLOR: Record<Song["difficulty"], string> = {
  E: "bg-sky-500",
  N: "bg-green-600",
  H: "bg-amber-500",
  EX: "bg-red-600",
};

/** One chart row (level, genre/title, BPM, chart link). Click toggles the mark. */
export function SongRow({
  song: s,
  marked,
  canMark,
  onToggle,
}: {
  song: Song;
  marked: boolean;
  canMark: boolean;
  onToggle: (chartId: string) => void;
}) {
  return (
    <li
      className={`flex items-center rounded-lg border-2 ${
        marked ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-transparent"
      }`}
    >
      <button
        type="button"
        aria-pressed={marked}
        disabled={!canMark}
        onClick={() => onToggle(s.chartId)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-2 text-left enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-900"
      >
        <span className="flex w-9 shrink-0 flex-col items-center gap-0.5">
          <span className="font-mono text-sm font-semibold leading-none">{s.level}</span>
          <span
            className={`rounded px-1 font-mono text-[10px] font-bold leading-4 text-white ${DIFFICULTY_COLOR[s.difficulty]}`}
          >
            {s.difficulty}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          {/* Some charts have no genre: show the title as the main line instead. */}
          <span className="block truncate">{s.genre || s.title}</span>
          {s.genre && <span className="block truncate text-xs text-neutral-500">{s.title}</span>}
        </span>
        <span className="shrink-0 text-right font-mono text-sm">
          <span className="block">{s.realBpm}</span>
          {s.bpm !== String(s.realBpm) && (
            <span className="block text-xs text-neutral-500">{s.bpm}</span>
          )}
        </span>
      </button>
      <a
        href={CHART_URL + encodeURIComponent(s.chartId)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${s.title} の譜面を開く`}
        className="shrink-0 rounded-md p-3 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
      >
        <ExternalLinkIcon />
      </a>
    </li>
  );
}

function ExternalLinkIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}
