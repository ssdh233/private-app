import { PopnNav } from "../popn-nav";
import { PickView } from "./pick-view";

export default function PopnPick() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <PopnNav active="pick" />
      <PickView />
    </main>
  );
}
