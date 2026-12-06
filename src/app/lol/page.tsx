import type { Metadata } from "next";
import { LolPick } from "./lol-pick";

export const metadata: Metadata = { title: "LoL ランダムピック" };

export default function Lol() {
  return <LolPick />;
}
