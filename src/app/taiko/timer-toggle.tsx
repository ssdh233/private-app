"use client";

import { useSession } from "@/lib/use-session";
import { storedFlag } from "@/lib/stored-flag";

const { useFlag: useTimersHidden, toggle } = storedFlag("taiko-timers-hidden");

/** Whether the timers of the songs are shown, on every page of this browser. */
export const useTimersShown = () => !useTimersHidden();

/** Shows or hides the timers; one that runs goes on while hidden. Signed out there are none. */
export function TimerToggle() {
  const session = useSession();
  const shown = useTimersShown();
  if (!session) return null;
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={toggle}
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${
        shown
          ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
          : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
      }`}
    >
      タイマー
    </button>
  );
}
