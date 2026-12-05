import songs from "@/data/popn.json";
import { SongList } from "./song-list";

export default function Popn() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <h1 className="mb-3 text-2xl font-semibold">popn</h1>
      <SongList songs={songs} />
    </main>
  );
}
