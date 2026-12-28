"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

/** Inside a section, the top-left link names it and leads back to its top page. */
const SECTIONS: Record<string, string> = {
  anime: "アニメ",
  popn: "popn",
  lol: "LOL",
  rss: "RSS",
  taiko: "太鼓",
};

/** The id of a place next to the section's name, for the section to fill through a portal. */
export const HEADER_SLOT = "header-slot";

export function Header() {
  const session = useSession();
  const section = usePathname().split("/")[1] ?? "";
  const title = SECTIONS[section];

  // The top page reveals nothing until signed in, not even the menu's section names.
  if (!section && !session) return null;

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
      <div className="mx-auto flex h-12 w-full max-w-3xl items-center gap-3 px-4">
        <Link href={title ? `/${section}` : "/"} className="truncate font-semibold">
          {title ?? "private"}
        </Link>
        <div id={HEADER_SLOT} className="flex min-w-0 flex-1 items-center gap-2 empty:hidden" />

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
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full bg-green-500" aria-hidden="true" />
              <span className="truncate text-neutral-600 dark:text-neutral-400">
                {/* Single-user site: show the handle instead of the email. */}
                ssdh233
              </span>
            </span>
          )}

          <SiteMenu signedIn={!!session} />
        </div>
      </div>
    </header>
  );
}

/** "⋯" popup: the top page and every section, from anywhere. */
function SiteMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Close on navigation, outside click and Escape.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const links = [["/", "private（トップ）"], ...Object.entries(SECTIONS).map(([k, t]) => [`/${k}`, t])];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="メニュー"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-md border border-neutral-300 px-2 py-1 dark:border-neutral-700"
      >
        ⋯
      </button>
      {open && (
        <ul className="absolute right-0 mt-1 min-w-40 rounded-md border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-950">
          {links.map(([href, label]) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => setOpen(false)}
                className="block px-3 py-1.5 whitespace-nowrap hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                {label}
              </Link>
            </li>
          ))}
          {signedIn && (
            <li className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  supabase?.auth.signOut();
                }}
                className="block w-full px-3 py-1.5 text-left whitespace-nowrap hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                ログアウト
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
