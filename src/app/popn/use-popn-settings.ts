"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_settings";

export type PopnFilter = {
  level: number | null;
  difficulty: "E" | "N" | "H" | "EX" | null;
  markedOnly: boolean;
};

/** Per level: chart id just above the "---ここまで---" divider (missing = divider at the top). */
export type PopnProgress = Record<string, string>;

export const DEFAULT_FILTER: PopnFilter = { level: null, difficulty: null, markedOnly: false };

/** Last used /popn filters, stored per user in Supabase. */
export function usePopnSettings() {
  const session = useSession();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState<{
    userId: string;
    filter: PopnFilter;
    progress: PopnProgress;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("level, difficulty, marked_only, progress")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        setLoaded({
          userId,
          filter: data
            ? { level: data.level, difficulty: data.difficulty, markedOnly: data.marked_only }
            : DEFAULT_FILTER,
          progress: (data?.progress as PopnProgress | undefined) ?? {},
        });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    async (filter: PopnFilter) => {
      if (!supabase || !userId) return;
      const { error } = await supabase
        .from(TABLE)
        .upsert({
          user_id: userId,
          level: filter.level,
          difficulty: filter.difficulty,
          marked_only: filter.markedOnly,
          updated_at: new Date().toISOString(),
        });
      setError(error ? error.message : null);
    },
    [userId],
  );

  /** Saves the whole progress map (only the progress column is written). */
  const saveProgress = useCallback(
    async (progress: PopnProgress) => {
      if (!supabase || !userId) return;
      const { error } = await supabase
        .from(TABLE)
        .upsert({ user_id: userId, progress, updated_at: new Date().toISOString() });
      setError(error ? error.message : null);
    },
    [userId],
  );

  // Signed out (or no Supabase): defaults, nothing to wait for.
  const ready = session === null || (!!userId && loaded?.userId === userId);
  const mine = loaded && loaded.userId === userId ? loaded : null;
  const initial = mine?.filter ?? DEFAULT_FILTER;
  const initialProgress = mine?.progress ?? {};

  return { ready, initial, initialProgress, save, saveProgress, error };
}
