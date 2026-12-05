import { PopnNav } from "./popn-nav";
import { SongList } from "./song-list";

export default function Popn() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <PopnNav active="list" />
      <SongList />
    </main>
  );
}
