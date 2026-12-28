"use client";

import Link from "next/link";
import { useSession } from "@/lib/use-session";

/** Signed out, this page shows nothing but the login link (the header is hidden too). */
export default function Home() {
  const session = useSession();

  if (!session) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center p-8">
        {session === null && (
          <Link
            href="/login"
            className="rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-neutral-100 dark:text-neutral-900"
          >
            ログイン
          </Link>
        )}
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">ssdh233 private</h1>
      <nav>
        <ul className="flex flex-col gap-2">
          <li>
            <Link href="/popn" className="underline underline-offset-4">
              popn
            </Link>
          </li>
          <li>
            <Link href="/lol" className="underline underline-offset-4">
              lol
            </Link>
          </li>
          <li>
            <Link href="/anime" className="underline underline-offset-4">
              anime
            </Link>
          </li>
          <li>
            <Link href="/rss" className="underline underline-offset-4">
              rss
            </Link>
          </li>
          <li>
            <Link href="/taiko" className="underline underline-offset-4">
              taiko
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
