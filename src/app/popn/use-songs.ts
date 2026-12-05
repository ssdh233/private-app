"use client";

import { useEffect, useState } from "react";
import { withBasePath } from "@/lib/base-path";

export type Song = {
  chartId: string;
  genre: string;
  title: string;
  bpm: string;
  realBpm: number;
  level: number;
  /** E (Easy) / N (Normal) / H (Hyper) / EX */
  difficulty: "E" | "N" | "H" | "EX";
};

/** Loads public/data/popn.json (all charts). */
export function useSongs() {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(withBasePath("/data/popn.json"))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Song[]>;
      })
      .then(setSongs)
      .catch((e: Error) => setError(e.message));
  }, []);

  return { songs, error };
}
