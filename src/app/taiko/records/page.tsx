import type { Metadata } from "next";
import { TaikoNav } from "../taiko-nav";
import { RecordList } from "./record-list";

export const metadata: Metadata = { title: "太鼓 一覧" };

export default function TaikoRecordsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-4">
      <TaikoNav active="records" />
      <RecordList />
    </main>
  );
}
