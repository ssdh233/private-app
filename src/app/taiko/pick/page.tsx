import type { Metadata } from "next";
import { TaikoNav } from "../taiko-nav";
import { PickView } from "./pick-view";

export const metadata: Metadata = { title: "太鼓 選曲" };

export default function TaikoPickPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="pick" />
      <PickView />
    </main>
  );
}
