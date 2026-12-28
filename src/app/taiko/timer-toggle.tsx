"use client";

import { useSyncExternalStore } from "react";
import { useSession } from "@/lib/use-session";

const KEY = "taiko-timers-hidden";
const listeners = new Set<() => void>();
/** As stored; also works for this visit when storage is blocked. */
let hidden: boolean | undefined;

function readHidden() {
  if (hidden === undefined) {
    try {
      hidden = localStorage.getItem(KEY) === "1";
    } catch {
      hidden = false;
    }
  }
  return hidden;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Whether the timers of the songs are shown, on every page of this browser. */
export const useTimersShown = () => !useSyncExternalStore(subscribe, readHidden, () => false);

function toggle() {
  hidden = !readHidden();
  try {
    localStorage.setItem(KEY, hidden ? "1" : "0");
  } catch {
    // Only not remembered for the next visit.
  }
  listeners.forEach((l) => l());
}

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
      className={`ml-auto shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${
        shown
          ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
          : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
      }`}
    >
      タイマー
    </button>
  );
}
