// ランク: アイアン〜ダイヤは4段階 (各100LP)、マスター以上は LP だけ
export const TIERS = [
  ["IRON", "アイアン"],
  ["BRONZE", "ブロンズ"],
  ["SILVER", "シルバー"],
  ["GOLD", "ゴールド"],
  ["PLATINUM", "プラチナ"],
  ["EMERALD", "エメラルド"],
  ["DIAMOND", "ダイヤ"],
  ["MASTER", "マスター"],
  ["GRANDMASTER", "グランドマスター"],
  ["CHALLENGER", "チャレンジャー"],
];
export const APEX = TIERS.findIndex(([t]) => t === "MASTER");
export const tierIndex = (r) => TIERS.findIndex(([t]) => t === r.tier);
