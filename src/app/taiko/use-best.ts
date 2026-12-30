import { useMemo } from "react";
import { chartResults } from "./group";
import type { Chart } from "./songs";
import { useRecords } from "./use-taiko";

/** The records with resultsOf: the results of a chart, best first; and bestOf: the best of them (both null = not played yet); undefined until they are there. */
export function useBest() {
  const all = useRecords();
  const { records } = all;
  const found = useMemo(() => {
    const results = records && chartResults(records);
    if (!results) return undefined;
    const resultsOf = (c: Chart) => results(c.title, c.ura ? "おに（裏）" : "おに") ?? null;
    return { resultsOf, bestOf: (c: Chart) => resultsOf(c)?.[0] ?? null };
  }, [records]);
  return { ...all, resultsOf: found?.resultsOf, bestOf: found?.bestOf };
}
