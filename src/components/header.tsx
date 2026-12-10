"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

/** Inside a section, the top-left link names it and leads back to its top page. */
const SECTIONS: Record<string, string> = {
  anime: "アニメ",
  popn: "popn",
  lol: "LoL ランダムピック",
};

export function Header() {
  const session = useSession();
  const section = usePathname().split("/")[1] ?? "";
  const title = SECTIONS[section];

  return (
    <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
      <div className="mx-auto flex h-12 w-full max-w-3xl items-center gap-3 px-4">
        <Link href={title ? `/${section}` : "/"} className="truncate font-semibold">
          {title ?? "private"}
        </Link>

        <div className="ml-auto flex min-w-0 items-center gap-2 text-sm">
          {session === undefined && <span className="text-neutral-400">…</span>}

          {session === null && (
            <Link
              href="/login"
              className="rounded-md border border-neutral-300 px-3 py-1 dark:border-neutral-700"
            >
              ログイン
            </Link>
          )}

          {session && (
            <>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full bg-green-500" aria-hidden="true" />
                <span className="truncate text-neutral-600 dark:text-neutral-400">
                  {/* Single-user site: show the handle instead of the email. */}
                  ssdh233
                </span>
              </span>
              <button
                type="button"
                onClick={() => supabase?.auth.signOut()}
                className="shrink-0 rounded-md border border-neutral-300 px-3 py-1 dark:border-neutral-700"
              >
                ログアウト
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
