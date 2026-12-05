import { PopnNav } from "../popn-nav";
import { StatView } from "./stat-view";

export default function PopnStat() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <PopnNav active="stat" />
      <StatView />
    </main>
  );
}
