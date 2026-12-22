"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "lol_blacklist";

export type Rank = { tier: string; division: number | null; lp: number };

/** OP.GG at one moment: this season's solo-queue peak, current rank and games (see fetchProfile). */
export type Profile = {
  at: string;
  riotId: string;
  season: number | null;
  level: number | null;
  high: Rank | null;
  current: Rank | null;
  games: number;
  win: number;
  lose: number;
};

export type BlacklistInput = {
  puuid: string;
  riot_id: string;
  memo: string;
  /** Their snapshot when recorded. */
  them: Profile;
  /** My snapshot when recorded. */
  me: Profile;
};

export type BlacklistEntry = BlacklistInput & { id: string; created_at: string };

/** The signed-in user's blacklist, stored in Supabase. */
export function useBlacklist() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; entries: BlacklistEntry[] } | null>(null);
  const mine = state && state.userId === userId ? state : null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        setError(error?.message ?? null);
        if (!error) setState({ userId, entries: data as BlacklistEntry[] });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const change = useCallback((fn: (entries: BlacklistEntry[]) => BlacklistEntry[]) => {
    setState((prev) => prev && { ...prev, entries: fn(prev.entries) });
  }, []);

  /** Resolves to true when saved (otherwise `error` is set). */
  const add = useCallback(
    async (input: BlacklistInput): Promise<boolean> => {
      if (!supabase || !userId) return false;
      const { data, error } = await supabase
        .from(TABLE)
        .insert({ ...input, user_id: userId })
        .select()
        .single();
      setError(error?.message ?? null);
      if (error) return false;
      change((entries) => [data as BlacklistEntry, ...entries]);
      return true;
    },
    [userId, change],
  );

  const update = useCallback(
    async (id: string, patch: Partial<Pick<BlacklistEntry, "memo">>): Promise<boolean> => {
      if (!supabase) return false;
      const { error } = await supabase.from(TABLE).update(patch).eq("id", id);
      setError(error?.message ?? null);
      if (error) return false;
      change((entries) => entries.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      return true;
    },
    [change],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const { error } = await supabase.from(TABLE).delete().eq("id", id);
      setError(error?.message ?? null);
      if (!error) change((entries) => entries.filter((e) => e.id !== id));
    },
    [change],
  );

  return {
    /** undefined = signed out, loading or failed to load */
    entries: mine?.entries,
    signedOut: session === null,
    error,
    add,
    update,
    remove,
  };
}
