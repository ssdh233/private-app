import type { Metadata } from "next";
import { AnimeList } from "./anime-list";

export const metadata: Metadata = { title: "アニメ" };

export default function AnimePage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4">
      <AnimeList />
    </main>
  );
}
