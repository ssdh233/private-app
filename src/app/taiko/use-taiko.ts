"use client";

import { useCallback, useEffect, useState } from "react";
import { basePath } from "@/lib/base-path";
import { callFunction } from "@/lib/call-function";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { titleKey } from "./group";

export const DIFFICULTIES = ["かんたん", "ふつう", "むずかしい", "おに", "おに（裏）"];

/** What is saved. Keep in step with supabase/functions/taiko. */
export type RecordInput = {
  title: string;
  genre: string | null;
  difficulty: string | null;
  /** ★ 1–10, typed in. */
  level: number | null;
  score: number;
  ryou: number | null;
  ka: number | null;
  fuka: number | null;
  combo: number | null;
  renda: number | null;
  shinuchi: boolean;
  /** null = not known: saved before this existed. */
  cleared: boolean | null;
  /** ISO time the screenshot was taken. */
  played_at: string;
};
/** read_title: the title as the OCR read it; null = not known. */
export type TaikoRecord = RecordInput & { id: string; read_title: string | null };

/** Of taiko_records, for a TaikoRecord. */
export const COLUMNS =
  "id, title, genre, difficulty, level, score, ryou, ka, fuka, combo, renda, shinuchi, cleared, played_at, read_title";

const callTaiko = <T>(body: Record<string, unknown>) => callFunction<T>("taiko", body);

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** The reload of every list of results on the page: a result can be added on top of any of them. */
export const reloads = new Set<() => void>();

export async function saveRecord(record: RecordInput, readTitle: string, image: Blob) {
  await callTaiko<{ id: string }>({ action: "save", record, readTitle, image: await toBase64(image) });
  reloads.forEach((reload) => reload());
}

/** Corrects the values; the picture and its time stay. */
export const updateRecord = (id: string, record: RecordInput) => callTaiko<{ id: string }>({ action: "update", id, record });

/** The picture goes to the trash of Google Drive. */
export const deleteRecord = (id: string) => callTaiko<{ id: string }>({ action: "delete", id });

/** The screenshot of a record, from Google Drive. */
export const loadImage = (id: string) => callTaiko<Blob>({ action: "image", id });

/** Set while signing in to Google for Drive: /login (the only allowed return page) then comes back here. */
export const CONNECTING_KEY = "taiko-drive-connecting";

/** Whether the pictures can go to Google Drive; undefined = not known yet. */
export function useDrive() {
  const session = useSession();
  const userId = session?.user.id;
  const refreshToken = session?.provider_refresh_token;
  const [connected, setConnected] = useState<boolean>();
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!userId) return;
    try {
      // Back from Google: its token is in the session once, hand it to the function.
      const back = refreshToken && sessionStorage.getItem(CONNECTING_KEY);
      sessionStorage.removeItem(CONNECTING_KEY);
      const r = await callTaiko<{ connected: boolean }>(
        back ? { action: "connect", refreshToken } : { action: "status" },
      );
      setConnected(r.connected);
      setError(null);
    } catch (e) {
      setConnected(false);
      setError((e as Error).message);
    }
  }, [userId, refreshToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on sign-in
    check();
  }, [check]);

  const connect = useCallback(async () => {
    if (!supabase) return;
    sessionStorage.setItem(CONNECTING_KEY, "1");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}${basePath}/login/`,
        scopes: "https://www.googleapis.com/auth/drive.file",
        // Without these Google gives no refresh token.
        queryParams: { access_type: "offline", prompt: "consent" },
      },
    });
    if (error) {
      sessionStorage.removeItem(CONNECTING_KEY);
      setError(error.message);
    }
  }, []);

  return { signedOut: session === null, connected, error, connect, check };
}

/** Saved results, newest first. */
export function useRecords() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; records: TaikoRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data, error } = await supabase
      .from("taiko_records")
      .select(COLUMNS)
      .order("played_at", { ascending: false });
    setError(error?.message ?? null);
    if (!error) setState({ userId, records: data as TaikoRecord[] });
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on sign-in
    reload();
    reloads.add(reload);
    return () => void reloads.delete(reload);
  }, [reload]);

  return { signedOut: session === null, records: state?.userId === userId ? state?.records : undefined, error, reload };
}

/** The title saved the last time the OCR read this, so that a correction is made only once. records: newest first. */
export const findTitle = (records: TaikoRecord[], readTitle: string) =>
  (readTitle && records.find((r) => r.read_title && titleKey(r.read_title) === titleKey(readTitle))?.title) || null;

/** The ★ last saved for the same song and difficulty. records: newest first. */
export const findLevel = (records: TaikoRecord[], title: string, difficulty: string) =>
  records.find((r) => r.level !== null && r.difficulty === difficulty && titleKey(r.title) === titleKey(title))?.level ?? null;
