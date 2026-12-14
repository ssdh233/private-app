import type { Metadata } from "next";
import { LolApp } from "./lol-app";

export const metadata: Metadata = { title: "LOL" };

export default function Lol() {
  return <LolApp />;
}
