import type { Metadata } from "next";
import { TaikoNav } from "../taiko-nav";
import { DanView } from "./dan-view";

export const metadata: Metadata = { title: "太鼓 段位" };

export default function TaikoDanPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="dan" />
      <DanView />
    </main>
  );
}
