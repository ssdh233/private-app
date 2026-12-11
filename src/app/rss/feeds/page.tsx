import type { Metadata } from "next";
import { RssNav } from "../rss-nav";
import { FeedsView } from "./feeds-view";

export const metadata: Metadata = { title: "RSS 購読・通知" };

export default function RssFeedsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4 pb-16">
      <RssNav active="feeds" />
      <FeedsView />
    </main>
  );
}
