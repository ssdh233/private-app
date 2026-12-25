"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { basePath } from "@/lib/base-path";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { CONNECTING_KEY } from "../taiko/use-taiko";

export default function Login() {
  const session = useSession();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // Connecting Google Drive for /taiko passes through here.
  useEffect(() => {
    if (session && sessionStorage.getItem(CONNECTING_KEY)) router.replace("/taiko");
  }, [session, router]);

  if (!supabase) {
    return <main className="p-8 text-sm">Supabase が設定されていません（.env.local）。</main>;
  }
  const client = supabase;

  const signIn = async () => {
    setError(null);
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      // Back to this page; supabase-js picks up the ?code= and stores the session.
      options: { redirectTo: `${window.location.origin}${basePath}/login/` },
    });
    if (error) setError(error.message);
  };

  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">ログイン</h1>

      {session === undefined && <p className="text-sm text-neutral-500">確認中…</p>}

      {session && (
        <>
          <p className="text-sm">{session.user.email} でログイン中</p>
          <Link href="/popn" className="underline underline-offset-4">
            popn へ
          </Link>
          <button
            type="button"
            className="rounded-md border border-neutral-300 px-4 py-2 dark:border-neutral-700"
            onClick={() => client.auth.signOut()}
          >
            ログアウト
          </button>
        </>
      )}

      {session === null && (
        <button
          type="button"
          onClick={signIn}
          className="rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-neutral-100 dark:text-neutral-900"
        >
          Google でログイン
        </button>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
    </main>
  );
}
