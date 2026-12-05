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

export const DEFAULT_FILTER: PopnFilter = { level: null, difficulty: null, markedOnly: false };

/** Last used /popn filters, stored per user in Supabase. */
export function usePopnSettings() {
  const session = useSession();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState<{ userId: string; filter: PopnFilter } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("level, difficulty, marked_only")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        setLoaded({
          userId,
          filter: data
            ? { level: data.level, difficulty: data.difficulty, markedOnly: data.marked_only }
            : DEFAULT_FILTER,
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

  // Signed out (or no Supabase): defaults, nothing to wait for.
  const ready = session === null || (!!userId && loaded?.userId === userId);
  const initial = loaded && loaded.userId === userId ? loaded.filter : DEFAULT_FILTER;

  return { ready, initial, save, error };
}
