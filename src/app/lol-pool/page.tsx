import type { Metadata } from "next";
import { LolPool } from "./lol-pool";

export const metadata: Metadata = { title: "LoL チャンピオンプール" };

export default function LolPoolPage() {
  return <LolPool />;
}
