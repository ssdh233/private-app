import { PopnNav } from "./popn-nav";
import { SongList } from "./song-list";

export default function Popn() {
  // Fills the viewport below the 49px header; only the song list scrolls.
  return (
    <main className="mx-auto flex h-[calc(100dvh-3rem-1px)] w-full max-w-3xl flex-col px-4 pt-4">
      <PopnNav active="list" />
      <SongList />
    </main>
  );
}
