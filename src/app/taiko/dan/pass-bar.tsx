import { BADGE, LABEL } from "./pass-style";

/** How many of the songs reach each pass and how many reach none, as one stacked bar. */
export function PassBar({ gold, red, none }: { gold: number; red: number; none: number }) {
  const total = gold + red + none;
  const parts = [
    { label: LABEL.gold, count: gold, color: BADGE.gold },
    { label: LABEL.red, count: red, color: BADGE.red },
    { label: "未合格", count: none, color: "text-neutral-600 dark:text-neutral-300" },
  ];
  return (
    <div
      role="img"
      aria-label={parts.map((p) => `${p.label} ${p.count}曲`).join("、")}
      className="mt-1 flex h-5 overflow-hidden rounded bg-neutral-200 text-xs tabular-nums dark:bg-neutral-800"
    >
      {parts.map(
        ({ label, count, color }) =>
          count > 0 && (
            <span
              key={label}
              title={`${label} ${count}曲`}
              style={{ width: `${(count / total) * 100}%` }}
              // Wide enough for its number, also for one song of many.
              className={`flex min-w-6 items-center justify-center font-semibold ${color}`}
            >
              {count}
            </span>
          ),
      )}
    </div>
  );
}
