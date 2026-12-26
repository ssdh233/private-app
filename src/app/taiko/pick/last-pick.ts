const KEY = "taiko-last-pick";

/** One pick: its conditions and, per ★ group (highest first), the candidate and picked chart ids. */
export type LastPick = {
  /** Whether DLC / deleted songs are picked too. */
  dlc: boolean;
  deleted: boolean;
  /** Without the charts whose best result is 全良. Missing in picks from before this existed. */
  skipPerfect?: boolean;
  /** Whether songs of the 太鼓ミュージックパス are picked too. Missing in picks from before this existed. */
  pass?: boolean;
  /** Selected BPM bins. */
  bins: number[];
  /** Charts to pick per group key. */
  counts: Record<number, number>;
  groups: { key: number; candidates: string[]; picked: string[] }[];
};

/** The last pick made in this browser. */
export function loadLastPick(): LastPick | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export function saveLastPick(pick: LastPick) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pick));
  } catch {
    // Storage is full or blocked: the pick is only not there next time.
  }
}
