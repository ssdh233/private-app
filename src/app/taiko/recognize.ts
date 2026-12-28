// Reads the numbers off a result or difficulty (選曲) screen of 太鼓の達人 (PC version) by comparing with samples; no AI, no network.
// Pure functions on RGBA pixels, so that scripts can run them too.
// Every position below is in a 1920×1080 game screen.

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Samples = {
  digits: { digit: string; px: number[] }[];
  shinuchi: number[];
  difficulties: { name: string; px: number[] }[];
  /** Of the 選曲 screen, whose digits have another shape. */
  select: { digits: { digit: string; px: number[] }[]; shinuchi: number[] };
};

export const GAME_W = 1920;
export const GAME_H = 1080;

export const NUMBERS = {
  score: { x: 725, y: 582, w: 353, h: 68 },
  ryou: { x: 1200, y: 532, w: 172, h: 58 },
  ka: { x: 1200, y: 600, w: 172, h: 56 },
  fuka: { x: 1200, y: 666, w: 172, h: 56 },
  combo: { x: 1600, y: 545, w: 180, h: 65 },
  renda: { x: 1600, y: 645, w: 180, h: 65 },
} satisfies Record<string, Rect>;
export type NumberKey = keyof typeof NUMBERS;

export const TITLE: Rect = { x: 960, y: 30, w: 900, h: 75 };
export const GENRE: Rect = { x: 1550, y: 104, w: 260, h: 32 };
export const SHINUCHI: Rect = { x: 1034, y: 534, w: 42, h: 42 };
/** The face alone: 表 and 裏 differ only in its colour, and what is around it changes with the genre. */
export const DIFFICULTY: Rect = { x: 562, y: 580, w: 92, h: 92 };

/** The 魂 at the end of the gauge: grey-blue until the song is cleared, then lit in changing colours. */
const SOUL: Rect = { x: 1672, y: 430, w: 16, h: 60 };
/** Its red: 104 when not cleared, 218 and more when cleared. */
const MIN_SOUL_RED = 160;

/** 自己ベスト on the 選曲 screen. The regions begin after the longest label. */
export const SELECT_NUMBERS: Record<NumberKey, Rect> = {
  score: { x: 1290, y: 190, w: 205, h: 38 },
  ryou: { x: 1345, y: 236, w: 150, h: 38 },
  ka: { x: 1345, y: 279, w: 150, h: 38 },
  fuka: { x: 1345, y: 324, w: 150, h: 38 },
  combo: { x: 1345, y: 367, w: 150, h: 38 },
  renda: { x: 1345, y: 411, w: 150, h: 38 },
};
/** Without the subtitle, which begins at y = 322. */
export const SELECT_TITLE: Rect = { x: 110, y: 236, w: 1020, h: 78 };
export const SELECT_GENRE: Rect = { x: 420, y: 157, w: 400, h: 40 };
export const SELECT_SHINUCHI: Rect = { x: 1449, y: 146, w: 36, h: 36 };
/** Left of each card; the chosen one glows yellow there. */
const SELECT_GLOWS = ["かんたん", "ふつう", "むずかしい", "おに"].map((name, i) => ({
  name,
  rect: { x: 122 + Math.round(252.7 * i), y: 500, w: 6, h: 200 },
  /** The crown at the top of the chosen card. */
  crown: { x: 208 + Math.round(252.7 * i), y: 434, w: 60, h: 50 },
}));
/** Black pixels of its outline: about 700, but 0 for the pale crown of a song not cleared. */
const MIN_CROWN = 200;
/** How much yellow there is at least: the glow pulses; the panel has 15. */
const MIN_GLOW = 50;
/** The forehead of the おに face, and its colour for 表 and 裏. */
const SELECT_FACE: Rect = { x: 985, y: 594, w: 24, h: 12 };
const FACES = [
  { name: "おに", rgb: [219, 24, 133] },
  { name: "おに（裏）", rgb: [113, 53, 219] },
];

const CELL_W = 16;
/** The digits of the 選曲 screen are wider. */
const SELECT_CELL_W = 24;
const CELL_H = 24;
const ICON = 20;
/** Correlation with the sample from which a digit / an icon counts as recognized. */
const MIN_DIGIT = 0.8;
/** The small digits of the 選曲 screen suffer more when the screenshot was scaled or is a JPEG (0.77 seen). */
const MIN_SELECT_DIGIT = 0.7;
const MIN_ICON = 0.8;
/** Mean difference per colour channel up to which a face is the sample's. 表 and 裏 are 51 apart. */
const MAX_FACE = 25;

type Ink = (p: Pixels, x: number, y: number) => boolean;

const isWhite: Ink = (p, x, y) => {
  const i = (y * p.width + x) * 4;
  return Math.min(p.data[i], p.data[i + 1], p.data[i + 2]) > 200;
};

const isBlack: Ink = (p, x, y) => {
  const i = (y * p.width + x) * 4;
  return Math.max(p.data[i], p.data[i + 1], p.data[i + 2]) < 128;
};

type Glyph = Rect & { mask: Set<number> };

/**
 * Shapes of the ink, left to right. White ones are closed in by their black outline; the (whitish) panel touches the
 * edge and is dropped.
 */
function glyphs(p: Pixels, r: Rect, ink: Ink = isWhite, minH = 24): Glyph[] {
  const seen = new Uint8Array(r.w * r.h);
  const found: Glyph[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !ink(p, r.x + (start % r.w), r.y + Math.floor(start / r.w))) continue;
    const mask = new Set<number>();
    const stack = [start];
    seen[start] = 1;
    let [x0, x1, y0, y1] = [r.w, 0, r.h, 0];
    while (stack.length) {
      const i = stack.pop()!;
      mask.add(i);
      const x = i % r.w;
      const y = Math.floor(i / r.w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= r.w || ny >= r.h) continue;
        const n = ny * r.w + nx;
        if (seen[n] || !ink(p, r.x + nx, r.y + ny)) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (x0 === 0 || y0 === 0 || x1 === r.w - 1 || y1 === r.h - 1) continue;
    found.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, mask });
  }
  // Specks and the gaps between outlines are far lower than a digit.
  return found.filter((g) => g.h >= minH).sort((a, b) => a.x - b.x);
}

/** A glyph scaled to the cell's height and centred, so that "1" stays narrow. Values 0–99. */
function cell(g: Glyph, regionW: number, cellW = CELL_W): number[] {
  const scale = g.h / CELL_H;
  const left = (cellW - g.w / scale) / 2;
  const SUB = 4;
  const out: number[] = [];
  for (let cy = 0; cy < CELL_H; cy++)
    for (let cx = 0; cx < cellW; cx++) {
      let n = 0;
      for (let sy = 0; sy < SUB; sy++)
        for (let sx = 0; sx < SUB; sx++) {
          const x = Math.floor((cx + (sx + 0.5) / SUB - left) * scale);
          const y = Math.floor((cy + (sy + 0.5) / SUB) * scale);
          if (x >= 0 && x < g.w && g.mask.has((g.y + y) * regionW + g.x + x)) n++;
        }
      out.push(Math.round((n / SUB ** 2) * 99));
    }
  return out;
}

/** The digits of a region as cells (also used to make the samples). */
export const digitCells = (p: Pixels, r: Rect) => glyphs(p, r).map((g) => cell(g, r.w));

/** The same for the black digits of the 選曲 screen. */
export const selectDigitCells = (p: Pixels, r: Rect) =>
  glyphs(p, r, isBlack, 20).map((g) => cell(g, r.w, SELECT_CELL_W));

/** A region averaged down to ICON×ICON, RGB. */
export function icon(p: Pixels, r: Rect): number[] {
  const out: number[] = [];
  for (let cy = 0; cy < ICON; cy++)
    for (let cx = 0; cx < ICON; cx++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = Math.floor((cy * r.h) / ICON); y < Math.floor(((cy + 1) * r.h) / ICON); y++)
        for (let x = Math.floor((cx * r.w) / ICON); x < Math.floor(((cx + 1) * r.w) / ICON); x++) {
          const i = ((r.y + y) * p.width + r.x + x) * 4;
          for (let c = 0; c < 3; c++) sum[c] += p.data[i + c];
          n++;
        }
      out.push(...sum.map((s) => Math.round(s / n)));
    }
  return out;
}

/** Correlation, -1 to 1. */
export function similarity(a: number[], b: number[]) {
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** Mean absolute difference, 0 to 255. */
export const difference = (a: number[], b: number[]) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;

/** null = no digits, or one that looks like none of the samples. */
function readNumber(cells: number[][], digits: Samples["digits"], min = MIN_DIGIT): number | null {
  let text = "";
  for (const c of cells) {
    let best = { digit: "", s: min };
    for (const t of digits) {
      const s = similarity(c, t.px);
      if (s > best.s) best = { digit: t.digit, s };
    }
    if (!best.digit) return null;
    text += best.digit;
  }
  return text ? Number(text) : null;
}

export type Numbers = Record<NumberKey, number | null> & {
  shinuchi: boolean;
  difficulty: string | null;
  cleared: boolean;
};

/** p must be the game screen at 1920×1080. */
export function recognize(p: Pixels, samples: Samples): Numbers {
  const numbers = Object.fromEntries(
    Object.entries(NUMBERS).map(([k, r]) => [k, readNumber(digitCells(p, r), samples.digits)]),
  ) as Record<NumberKey, number | null>;
  const face = icon(p, DIFFICULTY);
  const [nearest] = samples.difficulties
    .map((d) => ({ name: d.name, off: difference(face, d.px) }))
    .sort((a, b) => a.off - b.off);
  return {
    ...numbers,
    shinuchi: similarity(icon(p, SHINUCHI), samples.shinuchi) >= MIN_ICON,
    difficulty: nearest.off <= MAX_FACE ? nearest.name : null,
    cleared: meanColour(p, SOUL)[0] >= MIN_SOUL_RED,
  };
}

function meanColour(p: Pixels, r: Rect) {
  const sum = [0, 0, 0];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) for (let c = 0; c < 3; c++) sum[c] += p.data[(y * p.width + x) * 4 + c];
  return sum.map((s) => s / (r.w * r.h));
}

function countDark(p: Pixels, r: Rect) {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      const i = (y * p.width + x) * 4;
      if (Math.max(p.data[i], p.data[i + 1], p.data[i + 2]) < 90) n++;
    }
  return n;
}

/** 自己ベスト of the chosen difficulty on the 選曲 screen; null = not that screen. p must be the game screen at 1920×1080. */
export function recognizeSelect(p: Pixels, samples: Samples): Numbers | null {
  const [chosen] = SELECT_GLOWS.map(({ name, rect, crown }) => {
    const [r, g, b] = meanColour(p, rect);
    return { name, crown, yellow: Math.min(r, g) - b };
  }).sort((a, b) => b.yellow - a.yellow);
  if (chosen.yellow < MIN_GLOW) return null;
  const numbers = Object.fromEntries(
    Object.entries(SELECT_NUMBERS).map(([k, r]) => [
      k,
      readNumber(selectDigitCells(p, r), samples.select.digits, MIN_SELECT_DIGIT),
    ]),
  ) as Record<NumberKey, number | null>;
  if (numbers.score === null && numbers.ka === null && numbers.fuka === null) return null;

  const face = meanColour(p, SELECT_FACE);
  return {
    ...numbers,
    shinuchi: similarity(icon(p, SELECT_SHINUCHI), samples.select.shinuchi) >= MIN_ICON,
    difficulty:
      chosen.name === "おに" ? (FACES.find((f) => difference(face, f.rgb) <= MAX_FACE)?.name ?? null) : chosen.name,
    cleared: countDark(p, chosen.crown) >= MIN_CROWN,
  };
}

/** Where the game may be in a screenshot: all of it, or one monitor of a wide one. */
export function gameRects(width: number, height: number): Rect[] {
  const ratio = GAME_W / GAME_H;
  if (Math.abs(width / height - ratio) < 0.02) return [{ x: 0, y: 0, w: width, h: height }];
  if (width / height > ratio) {
    const w = Math.round(height * ratio);
    return [0, width - w, Math.round((width - w) / 2)].map((x) => ({ x, y: 0, w, h: height }));
  }
  const h = Math.round(width / ratio);
  return [Math.round((height - h) / 2), 0, height - h].map((y) => ({ x: 0, y, w: width, h }));
}

/** White text (the title, the genre) as black on white, for OCR. min: the darkest channel of the text. */
export function textMask(p: Pixels, { x, y, w, h }: Rect, min = 155): Pixels {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i++) {
    const j = ((y + Math.floor(i / w)) * p.width + x + (i % w)) * 4;
    data.fill(Math.min(p.data[j], p.data[j + 1], p.data[j + 2]) < min ? 255 : 0, i * 4, i * 4 + 3);
  }
  return { data, width: w, height: h };
}
