import type { Metadata } from "next";
import { RssNav } from "./rss-nav";
import { ItemsView } from "./items-view";

export const metadata: Metadata = { title: "RSS" };

export default function RssPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4 pb-16">
      <RssNav active="items" />
      <ItemsView />
    </main>
  );
}
