"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_settings";

/** One pick: its conditions and, per group (highest first), the candidate and picked chart ids. */
export type LastPick = {
  onlyMarked: boolean;
  /** Selected BPM bins. */
  bins: number[];
  /** Charts to pick per group key. */
  counts: Record<number, number>;
  groups: { key: number; candidates: string[]; picked: string[] }[];
};

/** The last /popn/pick result, stored per user in Supabase. Only while signed in. */
export function useLastPick() {
  const session = useSession();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState<{ userId: string; pick: LastPick | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Saves run one after another, so the latest one always wins.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("last_pick")
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        setLoaded({ userId, pick: (data?.last_pick as LastPick | null | undefined) ?? null });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    (pick: LastPick) => {
      const db = supabase;
      if (!db || !userId) return;
      queue.current = queue.current.then(async () => {
        const { error } = await db
          .from(TABLE)
          .upsert({ user_id: userId, last_pick: pick, updated_at: new Date().toISOString() });
        setError(error ? error.message : null);
      });
    },
    [userId],
  );

  const mine = loaded && loaded.userId === userId ? loaded : null;
  return {
    // Signed out (or no Supabase): nothing to wait for.
    ready: session === null || !!mine,
    initial: mine?.pick ?? null,
    save,
    error,
  };
}
