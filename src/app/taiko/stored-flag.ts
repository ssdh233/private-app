import { useSyncExternalStore } from "react";

/** An on / off setting remembered in this browser; off until it is switched on. */
export function storedFlag(key: string) {
  const listeners = new Set<() => void>();
  /** As stored; also works for this visit when storage is blocked. */
  let on: boolean | undefined;

  function read() {
    if (on === undefined) {
      try {
        on = localStorage.getItem(key) === "1";
      } catch {
        on = false;
      }
    }
    return on;
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  return {
    useFlag: () => useSyncExternalStore(subscribe, read, () => false),
    toggle() {
      on = !read();
      try {
        localStorage.setItem(key, on ? "1" : "0");
      } catch {
        // Only not remembered for the next visit.
      }
      listeners.forEach((l) => l());
    },
  };
}
