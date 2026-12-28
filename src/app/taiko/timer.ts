const KEY = "taiko-play-timer";

/** The play time of the current song. Kept in this browser, so it goes on across pages and reloads. */
type Timer = {
  /** Milliseconds counted before the current run. */
  elapsed: number;
  /** When the current run started; null = stopped. */
  startedAt: number | null;
};

const ZERO: Timer = { elapsed: 0, startedAt: null };
const listeners = new Set<() => void>();

export function subscribeTimer(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener); // changed in another tab
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The stored text: the same value as long as nothing changed. */
export function timerSnapshot(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseTimer(text: string | null): Timer {
  try {
    return { ...ZERO, ...JSON.parse(text ?? "null") };
  } catch {
    return ZERO;
  }
}

export const elapsedAt = ({ elapsed, startedAt }: Timer, now: number) =>
  elapsed + (startedAt === null ? 0 : Math.max(0, now - startedAt));

function store(timer: Timer) {
  try {
    localStorage.setItem(KEY, JSON.stringify(timer));
  } catch {
    // Storage is blocked: there is no timer.
  }
  listeners.forEach((l) => l());
}

export function startTimer() {
  const timer = parseTimer(timerSnapshot());
  if (timer.startedAt === null) store({ ...timer, startedAt: Date.now() });
}

export const stopTimer = () => store({ elapsed: elapsedAt(parseTimer(timerSnapshot()), Date.now()), startedAt: null });

export const resetTimer = () => store(ZERO);

/** The timer in whole minutes, at least 1; 0 = it was not used. */
export function timerMinutes(): number {
  const ms = elapsedAt(parseTimer(timerSnapshot()), Date.now());
  return ms > 0 ? Math.max(1, Math.round(ms / 60_000)) : 0;
}
