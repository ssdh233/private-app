// /lol のページと scripts/fetch-lol-counters.mjs で共有する定義

// 自分のチャンピオンプール + Worlds 2026 Main Event でよく使われたもの
// (gol.gg, 2026-11-19 時点: mid 3回以上, jungle 5回以上)
export const POOL = {
  mid: [
    "Orianna",
    "Viktor",
    "Cassiopeia",
    "Akali",
    "Locke",
    "Taliyah",
    "Galio",
    "LeBlanc",
    "Yone",
    "Twisted Fate",
    "Syndra",
    "Annie",
    "Ryze",
    "Ahri",
    "Sylas",
    "Aurora",
  ],
  jg: [
    "Diana",
    "Naafiri",
    "Pantheon",
    "Jarvan IV",
    "Qiyana",
    "Wukong",
    "Lee Sin",
    // "Nocturne",
    // "Vi",
    "Trundle",
    "Xin Zhao",
  ],
};

// 表示名 → Riot のチャンピオン ID (Data Dragon / OP.GG の URL に使う)
const CHAMPION_ID = {
  "Lee Sin": "LeeSin",
  "Jarvan IV": "JarvanIV",
  LeBlanc: "Leblanc",
  Wukong: "MonkeyKing",
  "Twisted Fate": "TwistedFate",
  "Xin Zhao": "XinZhao",
};
export const championId = (name) => CHAMPION_ID[name] || name;

export const OPGG_POSITION = { mid: "mid", jg: "jungle" };
