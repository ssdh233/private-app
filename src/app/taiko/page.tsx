import type { Metadata } from "next";
import { TaikoReader } from "./taiko-reader";

export const metadata: Metadata = { title: "太鼓" };

export default function TaikoPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoReader />
    </main>
  );
}
