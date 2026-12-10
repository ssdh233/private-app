"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "anime";

export const SEASONS = ["冬", "春", "夏", "秋"] as const;

/** 分類 (what the anime is adapted from), in the order offered. */
export const SOURCES = ["オリジナル", "漫画", "ラノベ", "ゲーム", "小説", "Web小説", "その他"] as const;
export type Season = (typeof SEASONS)[number];

/** What the form edits. */
export type AnimeInput = {
  title: string;
  sub: string;
  thumbnail: string | null;
  source: string | null;
  studio: string | null;
  airedYear: number | null;
  airedSeason: Season | null;
  watched: string | null;
  flags: string[];
  anilistId: number | null;
};

export type Anime = AnimeInput & { id: string; createdAt: string };

type Row = {
  id: string;
  title: string;
  sub: string;
  thumbnail: string | null;
  source: string | null;
  studio: string | null;
  aired_year: number | null;
  aired_season: Season | null;
  watched: string | null;
  flags: string[] | null;
  anilist_id: number | null;
  created_at: string;
};

const fromRow = (r: Row): Anime => ({
  id: r.id,
  title: r.title,
  sub: r.sub,
  thumbnail: r.thumbnail,
  source: r.source,
  studio: r.studio,
  airedYear: r.aired_year,
  airedSeason: r.aired_season,
  watched: r.watched,
  flags: r.flags ?? [],
  anilistId: r.anilist_id,
  createdAt: r.created_at,
});

const toRow = (a: AnimeInput) => ({
  title: a.title,
  sub: a.sub,
  thumbnail: a.thumbnail,
  source: a.source,
  studio: a.studio,
  aired_year: a.airedYear,
  aired_season: a.airedSeason,
  watched: a.watched,
  flags: a.flags,
  anilist_id: a.anilistId,
});

/** The signed-in user's anime list, stored in Supabase. */
export function useAnime() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; items: Anime[] } | null>(null);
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
        if (error) setError(error.message);
        else setState({ userId, items: (data as Row[]).map(fromRow) });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /** Inserts (id null) or updates one entry. Resolves to an error message or null. */
  const save = useCallback(
    async (id: string | null, input: AnimeInput): Promise<string | null> => {
      if (!supabase || !userId) return "ログインしていません";
      const row = { ...toRow(input), updated_at: new Date().toISOString() };
      const { data, error } = id
        ? await supabase.from(TABLE).update(row).eq("id", id).select().single()
        : await supabase.from(TABLE).insert({ ...row, user_id: userId }).select().single();
      if (error) return error.message;
      const saved = fromRow(data as Row);
      setState((prev) => {
        const items = prev?.userId === userId ? prev.items : [];
        return {
          userId,
          items: id ? items.map((a) => (a.id === id ? saved : a)) : [saved, ...items],
        };
      });
      return null;
    },
    [userId],
  );

  const remove = useCallback(
    async (id: string): Promise<string | null> => {
      if (!supabase || !userId) return "ログインしていません";
      const { error } = await supabase.from(TABLE).delete().eq("id", id);
      if (error) return error.message;
      setState((prev) =>
        prev?.userId === userId ? { userId, items: prev.items.filter((a) => a.id !== id) } : prev,
      );
      return null;
    },
    [userId],
  );

  return {
    /** undefined = signed out or loading */
    items: mine?.items,
    signedOut: session === null,
    loading: session === undefined || (!!userId && !mine && !error),
    error,
    save,
    remove,
  };
}
