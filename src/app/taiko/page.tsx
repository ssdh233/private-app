import type { Metadata } from "next";
import { TaikoAdd } from "./taiko-add";
import { TaikoNav } from "./taiko-nav";

export const metadata: Metadata = { title: "太鼓" };

export default function TaikoPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="add" />
      <TaikoAdd />
    </main>
  );
}
