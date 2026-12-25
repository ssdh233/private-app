import { supabase } from "./supabase";

/** Calls a Supabase Edge Function; throws with the function's own error message. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase が設定されていません");
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.error) message = j.error;
    } catch {}
    throw new Error(message);
  }
  return data as T;
}
