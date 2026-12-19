/** BPM bins centered on multiples of 10: 96-105 -> 100, 106-115 -> 110. */
export const bpmBin = (bpm: number) => Math.floor((bpm + 4) / 10) * 10;

/** Bin of charts whose real BPM cannot be measured ("???"); sorts after every other bin. */
export const UNKNOWN_BIN = Number.POSITIVE_INFINITY;

/** A chart's bin: UNKNOWN_BIN for "???" charts. */
export const songBin = (s: { realBpm: number; bpmUnknown: boolean }) =>
  s.bpmUnknown ? UNKNOWN_BIN : bpmBin(s.realBpm);

/** "100", or "???" for UNKNOWN_BIN. */
export const bpmBinLabel = (bin: number) => (bin === UNKNOWN_BIN ? "???" : String(bin));

/** "96〜105" for bin 100; "???" for UNKNOWN_BIN. */
export const bpmBinRange = (bin: number) => (bin === UNKNOWN_BIN ? "???" : `${bin - 4}〜${bin + 5}`);
