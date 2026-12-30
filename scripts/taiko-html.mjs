// Shared by the scripts that read saved pages of the 太鼓の達人譜面とか Wiki.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };

/** The text of some HTML, without the links to notes on the page ("*1"). */
export const text = (html) =>
  html
    .replace(/<a\b[^>]*class="note_super[^>]*>.*?<\/a>/gs, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
      dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all),
    )
    .trim();
