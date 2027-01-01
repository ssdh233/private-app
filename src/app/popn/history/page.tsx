import { PopnNav } from "../popn-nav";
import { HistoryView } from "./history-view";

export default function PopnHistory() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <PopnNav active="history" />
      <HistoryView />
    </main>
  );
}
