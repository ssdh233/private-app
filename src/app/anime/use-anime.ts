"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "anime";

export const SEASONS = ["冬", "春", "夏", "秋"] as const;
export type Season = (typeof SEASONS)[number];

/** 分類 (what the anime is adapted from), in the order offered. */
export const SOURCES = ["オリジナル", "漫画", "ラノベ", "ゲーム", "その他"] as const;

/** One season / sequel / movie of an anime. */
export type Part = {
  /** 第2期 / subtitle of a sequel; "" = none (e.g. the first season) */
  sub: string;
  studio: string | null;
  airedYear: number | null;
  airedSeason: Season | null;
  /** The AniList entry it was filled from. */
  anilistId: number | null;
};

/** What the form edits. */
export type AnimeInput = {
  title: string;
  thumbnail: string | null;
  source: string | null;
  parts: Part[];
  flags: string[];
  comment: string | null;
  /** Free form, e.g. "2026-12-10" or "2019頃". */
  lastWatched: string | null;
};

export type Anime = AnimeInput & { id: string; createdAt: string };

type Row = {
  id: string;
  title: string;
  thumbnail: string | null;
  source: string | null;
  parts: Partial<Part>[] | null;
  flags: string[] | null;
  comment: string | null;
  last_watched: string | null;
  created_at: string;
};

const fromRow = (r: Row): Anime => ({
  id: r.id,
  title: r.title,
  thumbnail: r.thumbnail,
  source: r.source,
  parts: (r.parts ?? []).map((p) => ({
    sub: p.sub ?? "",
    studio: p.studio ?? null,
    airedYear: p.airedYear ?? null,
    airedSeason: p.airedSeason ?? null,
    anilistId: p.anilistId ?? null,
  })),
  flags: r.flags ?? [],
  comment: r.comment,
  lastWatched: r.last_watched,
  createdAt: r.created_at,
});

const toRow = (a: AnimeInput) => ({
  title: a.title,
  thumbnail: a.thumbnail,
  source: a.source,
  parts: a.parts,
  flags: a.flags,
  comment: a.comment,
  last_watched: a.lastWatched,
});

/** Broadcast order key of a part; unknown sorts last. */
export const partKey = (p: Part) =>
  p.airedYear === null ? Infinity : p.airedYear * 4 + (p.airedSeason ? SEASONS.indexOf(p.airedSeason) : 0);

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
