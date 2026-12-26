import type { Metadata } from "next";
import { TaikoNav } from "../taiko-nav";
import { ZenryoView } from "./zenryo-view";

export const metadata: Metadata = { title: "太鼓 全良難易度表" };

export default function TaikoZenryoPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="zenryo" />
      <ZenryoView />
    </main>
  );
}
