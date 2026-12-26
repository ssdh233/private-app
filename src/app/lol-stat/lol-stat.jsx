"use client";

// レーンの勝ち負けの表示と、/lol の各タブで共通の部品 (画面は pick / review に統合した)
import "../lol/lol.css";
import "./lol-stat.css";

// OP.GG のレーン戦スコア (lane_score: 開始14分間に同じロールの相手をどれだけ上回ったか、自分:相手 = x:100-x)
// 自分側のスコアで判定
const BUCKETS = [
  { key: "bigwin", label: "大勝ち", test: (s) => s >= 61 },
  { key: "win", label: "勝ち", test: (s) => s >= 55 },
  { key: "even", label: "五分", test: (s) => s >= 46 },
  { key: "lose", label: "負け", test: (s) => s >= 40 },
  { key: "biglose", label: "大負け", test: () => true },
];
const bucketOf = (s) => BUCKETS.find((b) => b.test(s)).key;

// 対象はランク (ソロ/フレックス) だけ
const QUEUES = ["SOLORANKED", "FLEXRANKED"];

// ランクの position の試合のうち、レーンスコアのあるもの (games と同じ新しい順)
export const laneGames = (games, position) =>
  (games ?? []).filter((g) => QUEUES.includes(g.type) && g.position === position && g.lane != null);

// 平均スコアと5段階ごとの試合数
export function summarize(games) {
  const counts = Object.fromEntries(BUCKETS.map((b) => [b.key, 0]));
  let lane = 0;
  for (const g of games) {
    counts[bucketOf(g.lane)]++;
    lane += g.lane;
  }
  const n = games.length;
  return { n, counts, avg: n ? lane / n : 0 };
}

const pct = (x) => `${Math.round(x * 100)}%`;

// 5段階の割合を横積みの棒で
function BucketBar({ counts }) {
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className="stat-bar">
      {BUCKETS.map((b) =>
        counts[b.key] ? (
          <div
            key={b.key}
            className={`bg-${b.key}`}
            style={{ flexGrow: counts[b.key] }}
            title={`${b.label} ${counts[b.key]}試合 (${pct(counts[b.key] / n)})`}
          />
        ) : null
      )}
    </div>
  );
}

// 1試合のレーンの勝ち負けと数値 ("61:39 大勝ち")。スコアのない試合は何も出さない
export function LaneScore({ lane }) {
  if (lane == null) return null;
  const b = BUCKETS.find((x) => x.key === bucketOf(lane));
  return (
    <span className={`lane b-${b.key}`} title="レーン戦スコア (14分時点の対面比較)">
      {lane}:{100 - lane} {b.label}
    </span>
  );
}

// pick 用: レーンの平均スコアと分布の棒。試合がなければ何も出さない
export function LaneSummary({ s }) {
  if (!s?.n) return null;
  return (
    <div className="lane-summary" title={`ランク ${s.n}試合 · 14分時点の対面比較 (OP.GG)`}>
      <span>
        <span className="label">レーン</span>
        <b>{s.avg.toFixed(1)}</b>
      </span>
      <BucketBar counts={s.counts} />
    </div>
  );
}

export function Champ({ champ }) {
  return (
    <span className="stat-champ">
      {champ && <img src={champ.img} alt="" width={24} height={24} />}
      <span className="stat-champ-name">{champ?.name ?? "?"}</span>
    </span>
  );
}
