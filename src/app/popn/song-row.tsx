import type { Song } from "./use-songs";

const CHART_URL = "https://pop-toriaezu.com/chart/";
const DIFFICULTY_COLOR: Record<Song["difficulty"], string> = {
  E: "bg-sky-500",
  N: "bg-green-600",
  H: "bg-amber-500",
  EX: "bg-red-600",
};

/**
 * One chart row (level, genre/title, tags, BPM).
 * Clicking the row toggles the mark; genre/title opens the chart page; the pencil opens the editor.
 */
export function SongRow({
  song: s,
  marked,
  canMark,
  onToggle,
  onEdit,
}: {
  song: Song;
  marked: boolean;
  canMark: boolean;
  onToggle: (chartId: string) => void;
  /** Omit to hide the edit button. */
  onEdit?: (song: Song) => void;
}) {
  return (
    // The whole row toggles for mouse/touch; the level button is the keyboard-accessible toggle
    // (its click bubbles here). The link and the edit button stop propagation.
    <li
      onClick={() => canMark && onToggle(s.chartId)}
      className={`flex items-center gap-3 rounded-lg border-2 px-1 ${
        canMark ? "cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-900" : ""
      } ${marked ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-transparent"}`}
    >
      <button
        type="button"
        aria-pressed={marked}
        aria-label={`${s.title} をマーク`}
        disabled={!canMark}
        className="flex w-9 shrink-0 flex-col items-center gap-0.5 self-stretch rounded-md py-2"
      >
        <span className="font-mono text-sm font-semibold leading-none">{s.level}</span>
        <span
          className={`rounded px-1 font-mono text-[10px] font-bold leading-4 text-white ${DIFFICULTY_COLOR[s.difficulty]}`}
        >
          {s.difficulty}
        </span>
      </button>
      <span className="min-w-0 flex-1 py-2">
        <a
          href={CHART_URL + encodeURIComponent(s.chartId)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          // Only the text itself is the link; the rest of the row stays a mark toggle.
          className="inline-flex max-w-full flex-col items-start align-top hover:underline"
        >
          {/* Some charts have no genre: show the title as the main line instead. */}
          <span className="max-w-full truncate">{s.genre || s.title}</span>
          {s.genre && <span className="max-w-full truncate text-xs text-neutral-500">{s.title}</span>}
        </a>
        {s.tags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {s.tags.map((t) => (
              <span
                key={t}
                className="rounded bg-neutral-200 px-1.5 text-[11px] leading-4 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {t}
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right font-mono text-sm">
        <span
          className={`block ${s.bpmEdited ? "text-sky-600 dark:text-sky-400" : ""}`}
          title={s.bpmEdited ? `手入力（自動計算: ${s.autoRealBpm}）` : undefined}
        >
          {s.realBpm}
        </span>
        {s.bpm !== String(s.realBpm) && (
          <span className="block text-xs text-neutral-500">{s.bpm}</span>
        )}
      </span>
      {onEdit && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(s);
          }}
          aria-label={`${s.title} を編集`}
          className="shrink-0 rounded-md p-3 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <PencilIcon />
        </button>
      )}
    </li>
  );
}

function PencilIcon() {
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
