import type { Metadata } from "next";
import { LolStat } from "./lol-stat";

export const metadata: Metadata = { title: "LoL レーン戦績" };

export default function LolStatPage() {
  return <LolStat />;
}
