"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const ACCOUNTS = "lol_record_accounts";
const RECORDS = "lol_records";

export type RecordAccount = { id: string; name: string; created_at: string };

export type RankRecordInput = {
  account_id: string;
  tier: string;
  /** null = Master and above. */
  division: number | null;
  /** "2026-12-25"; null = the day is unknown. */
  reached_on: string | null;
};

export type RankRecord = RankRecordInput & { id: string; created_at: string };

type Data = { accounts: RecordAccount[]; records: RankRecord[] };

/** The signed-in user's accounts and the days each rank was reached, stored in Supabase. */
export function useRecords() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<(Data & { userId: string }) | null>(null);
  const mine = state && state.userId === userId ? state : null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    Promise.all([
      supabase.from(ACCOUNTS).select("*").order("created_at"),
      supabase.from(RECORDS).select("*"),
    ]).then(([a, r]) => {
      if (cancelled) return;
      const error = a.error ?? r.error;
      setError(error?.message ?? null);
      if (!error) {
        setState({
          userId,
          accounts: a.data as RecordAccount[],
          records: r.data as RankRecord[],
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const change = useCallback((fn: (data: Data) => Partial<Data>) => {
    setState((prev) => prev && { ...prev, ...fn(prev) });
  }, []);

  /** Resolves to the new account, or null when not saved (`error` is set). */
  const addAccount = useCallback(
    async (name: string): Promise<RecordAccount | null> => {
      if (!supabase || !userId) return null;
      const { data, error } = await supabase
        .from(ACCOUNTS)
        .insert({ name, user_id: userId })
        .select()
        .single();
      setError(error?.message ?? null);
      if (error) return null;
      const account = data as RecordAccount;
      change((d) => ({ accounts: [...d.accounts, account] }));
      return account;
    },
    [userId, change],
  );

  const renameAccount = useCallback(
    async (id: string, name: string) => {
      if (!supabase) return;
      const { error } = await supabase.from(ACCOUNTS).update({ name }).eq("id", id);
      setError(error?.message ?? null);
      if (!error) {
        change((d) => ({ accounts: d.accounts.map((a) => (a.id === id ? { ...a, name } : a)) }));
      }
    },
    [change],
  );

  /** Its records go with it (on delete cascade). */
  const removeAccount = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const { error } = await supabase.from(ACCOUNTS).delete().eq("id", id);
      setError(error?.message ?? null);
      if (!error) {
        change((d) => ({
          accounts: d.accounts.filter((a) => a.id !== id),
          records: d.records.filter((r) => r.account_id !== id),
        }));
      }
    },
    [change],
  );

  const addRecord = useCallback(
    async (input: RankRecordInput) => {
      if (!supabase || !userId) return;
      const { data, error } = await supabase
        .from(RECORDS)
        .insert({ ...input, user_id: userId })
        .select()
        .single();
      setError(error?.message ?? null);
      if (!error) change((d) => ({ records: [...d.records, data as RankRecord] }));
    },
    [userId, change],
  );

  const removeRecord = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const { error } = await supabase.from(RECORDS).delete().eq("id", id);
      setError(error?.message ?? null);
      if (!error) change((d) => ({ records: d.records.filter((r) => r.id !== id) }));
    },
    [change],
  );

  return {
    /** undefined = signed out, loading or failed to load */
    accounts: mine?.accounts,
    records: mine?.records,
    signedOut: session === null,
    error,
    addAccount,
    renameAccount,
    removeAccount,
    addRecord,
    removeRecord,
  };
}
