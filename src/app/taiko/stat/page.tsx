import type { Metadata } from "next";
import { TaikoNav } from "../taiko-nav";
import { StatView } from "./stat-view";

export const metadata: Metadata = { title: "太鼓 統計" };

export default function TaikoStatPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="stat" />
      <StatView />
    </main>
  );
}
