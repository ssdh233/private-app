"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "lol_pick";
const SAVE_DELAY_MS = 1000;

export type LolPickData = {
  projects: unknown[];
  currentId: string | null;
  memos: Record<string, unknown>;
};

/** JSON with sorted keys: jsonb reorders keys, so plain JSON.stringify can't compare. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

const isValid = (d: unknown): d is LolPickData =>
  !!d && Array.isArray((d as LolPickData).projects) && (d as LolPickData).projects.length > 0;

/**
 * Syncs the /lol state with Supabase (lol_pick) while signed in.
 * - First load: the Supabase copy wins; if there is none, the local data is uploaded.
 * - Changes are saved after a short delay (and right away when the tab is hidden).
 * - When the tab becomes visible again, newer data from another device is pulled in.
 */
export function useLolSync(
  loaded: boolean,
  state: LolPickData,
  apply: (data: LolPickData) => void,
) {
  const session = useSession();
  const userId = session?.user.id ?? null;
  const [syncedUser, setSyncedUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const json = useMemo(() => stableStringify(state), [state]);
  // What Supabase holds as far as we know (null = nothing / unknown).
  const remoteJson = useRef<string | null>(null);
  const latest = useRef({ state, json });
  const applyRef = useRef(apply);
  useLayoutEffect(() => {
    latest.current = { state, json };
    applyRef.current = apply;
  });

  const [savedJson, setSavedJson] = useState<string | null>(null);
  const setRemote = (value: string | null) => {
    remoteJson.current = value;
    setSavedJson(value);
  };

  /** Fetches the Supabase copy and applies it if it differs. Returns an error message or null. */
  const pull = useCallback(async (): Promise<string | null> => {
    if (!supabase) return "Supabase is not configured";
    const { data, error } = await supabase.from(TABLE).select("data").maybeSingle();
    if (error) return error.message;
    if (data && isValid(data.data)) {
      const remote = stableStringify(data.data);
      remoteJson.current = remote;
      setSavedJson(remote);
      if (remote !== latest.current.json) applyRef.current(data.data);
    }
    return null;
  }, []);

  const push = useCallback(async (uid: string) => {
    if (!supabase) return;
    const { state, json } = latest.current;
    if (json === remoteJson.current) return;
    setSaving(true);
    const { error } = await supabase
      .from(TABLE)
      .upsert({ user_id: uid, data: state, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) {
      setError(error.message);
    } else {
      setError(null);
      setRemote(json);
    }
  }, []);

  const synced = !!userId && syncedUser === userId;

  // First load after the local data is ready (and again on sign-in / account switch).
  useEffect(() => {
    if (!loaded || !userId) return;
    let cancelled = false;
    remoteJson.current = null;
    // pull only sets state after its await, not synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    pull().then((err) => {
      if (cancelled) return;
      setError(err);
      if (!err) setSyncedUser(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, userId, pull]);

  // Debounced save.
  useEffect(() => {
    if (!synced || !userId || json === remoteJson.current) return;
    const timer = setTimeout(() => push(userId), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [json, synced, userId, push]);

  // Save right away when leaving; pull newer data when coming back.
  useEffect(() => {
    if (!synced || !userId) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") push(userId);
      else if (latest.current.json === remoteJson.current) pull().then(setError);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
    };
  }, [synced, userId, push, pull]);

  return {
    /** undefined = checking session, false = signed out / no Supabase. */
    signedIn: supabase ? (session === undefined ? undefined : !!session) : false,
    synced,
    saving: saving || (synced && json !== savedJson),
    error,
  };
}
