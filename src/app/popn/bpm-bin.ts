/** BPM bins centered on multiples of 10: 96-105 -> 100, 106-115 -> 110. */
export const bpmBin = (bpm: number) => Math.floor((bpm + 4) / 10) * 10;

/** "96〜105" for bin 100. */
export const bpmBinRange = (bin: number) => `${bin - 4}〜${bin + 5}`;
