"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "lol_review_memos";

/** What the form and the game provide. */
export type ReviewMemoInput = {
  game_id: string;
  game_at: string;
  champ: number;
  opp: number | null;
  position: string | null;
  win: boolean;
  /** In-game time, free form ("5:30"); "" = none. */
  game_time: string;
  genre: string;
  detail: string;
  /** The memo holds regardless of own champion (shown without it). */
  hide_champ: boolean;
  /** The memo holds regardless of the opponent. */
  hide_opp: boolean;
};

export type ReviewMemo = ReviewMemoInput & {
  id: string;
  important: boolean;
  archived: boolean;
  /** When to look back at it next (3 days after writing, 3 days after that, then every 7 days until archived). */
  review_at: string;
  created_at: string;
};

/** The signed-in user's review memos, stored in Supabase. */
export function useReviewMemos() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; memos: ReviewMemo[] } | null>(null);
  const mine = state && state.userId === userId ? state : null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("*")
      .then(({ data, error }) => {
        if (cancelled) return;
        setError(error?.message ?? null);
        if (!error) setState({ userId, memos: data as ReviewMemo[] });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const change = useCallback((fn: (memos: ReviewMemo[]) => ReviewMemo[]) => {
    setState((prev) => prev && { ...prev, memos: fn(prev.memos) });
  }, []);

  /** Resolves to true when saved (otherwise `error` is set). */
  const add = useCallback(
    async (input: ReviewMemoInput): Promise<boolean> => {
      if (!supabase || !userId) return false;
      const { data, error } = await supabase
        .from(TABLE)
        .insert({ ...input, user_id: userId })
        .select()
        .single();
      setError(error?.message ?? null);
      if (error) return false;
      change((memos) => [...memos, data as ReviewMemo]);
      return true;
    },
    [userId, change],
  );

  /** Resolves to true when saved (otherwise `error` is set). */
  const update = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          ReviewMemo,
          | "game_time"
          | "genre"
          | "detail"
          | "hide_champ"
          | "hide_opp"
          | "important"
          | "archived"
          | "review_at"
          // 次の試合のメモを実際の試合に付け替えるとき
          | "game_id"
          | "game_at"
          | "champ"
          | "opp"
          | "position"
          | "win"
        >
      >,
    ): Promise<boolean> => {
      if (!supabase) return false;
      const { error } = await supabase.from(TABLE).update(patch).eq("id", id);
      setError(error?.message ?? null);
      if (error) return false;
      change((memos) => memos.map((m) => (m.id === id ? { ...m, ...patch } : m)));
      return true;
    },
    [change],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const { error } = await supabase.from(TABLE).delete().eq("id", id);
      setError(error?.message ?? null);
      if (!error) change((memos) => memos.filter((m) => m.id !== id));
    },
    [change],
  );

  return {
    /** undefined = signed out, loading or failed to load */
    memos: mine?.memos,
    signedOut: session === null,
    error,
    add,
    update,
    remove,
  };
}
