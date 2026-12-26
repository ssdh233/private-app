import { useMemo } from "react";
import { bestResults } from "./group";
import type { Chart } from "./songs";
import { useRecords } from "./use-taiko";

/** The records with bestOf: the best result of a chart (null = not played yet); undefined until they are there. */
export function useBest() {
  const all = useRecords();
  const { records } = all;
  const bestOf = useMemo(() => {
    const best = records && bestResults(records);
    return best && ((c: Chart) => best(c.title, c.ura ? "おに（裏）" : "おに") ?? null);
  }, [records]);
  return { ...all, bestOf };
}
