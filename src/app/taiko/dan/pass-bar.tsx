import { BADGE, LABEL } from "./pass-style";

/** How many of the songs reach each pass, as one stacked bar; the rest of it is the songs without a pass. */
export function PassBar({ gold, red, total }: { gold: number; red: number; total: number }) {
  const parts = [
    { pass: "gold", count: gold },
    { pass: "red", count: red },
  ] as const;
  return (
    <div className="mt-1 flex items-center gap-3 text-xs tabular-nums">
      <div
        role="img"
        aria-label={`${total}曲中 ${parts.map((p) => `${LABEL[p.pass]} ${p.count}曲`).join("、")}`}
        className="flex h-5 min-w-0 flex-1 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800"
      >
        {parts.map(
          ({ pass, count }) =>
            count > 0 && (
              <span
                key={pass}
                title={`${LABEL[pass]} ${count}曲`}
                style={{ width: `${(count / total) * 100}%` }}
                // Wide enough for its number, also for one song of many.
                className={`flex min-w-6 items-center justify-center font-semibold ${BADGE[pass]}`}
              >
                {count}
              </span>
            ),
        )}
      </div>
      <span className="shrink-0 text-neutral-500">{total} 曲</span>
    </div>
  );
}
