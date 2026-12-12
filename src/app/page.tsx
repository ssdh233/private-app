import Link from "next/link";

export default function Home() {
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
            <Link href="/lol-stat" className="underline underline-offset-4">
              lol-stat
            </Link>
          </li>
          <li>
            <Link href="/lol-pool" className="underline underline-offset-4">
              lol-pool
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
        </ul>
      </nav>
    </main>
  );
}
