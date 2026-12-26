"use client";

import { useEffect, useMemo, useState } from "react";
import { RIOT_ID, fetchChampions } from "../lol/summoner";
import { useGameStore } from "../lol/games";
import "../lol/lol.css";
import "./lol-stat.css";

// OP.GG のレーン戦スコア (lane_score: 開始14分間に同じロールの相手をどれだけ上回ったか、自分:相手 = x:100-x)
const RECENT = 50;
const CHAMP_RECENT = 10; // チャンプ別の「直近」で数える試合数 (チャンプごと)

// 自分側のスコアで判定
const BUCKETS = [
  { key: "bigwin", label: "大勝ち", test: (s) => s >= 61 },
  { key: "win", label: "勝ち", test: (s) => s >= 55 },
  { key: "even", label: "五分", test: (s) => s >= 46 },
  { key: "lose", label: "負け", test: (s) => s >= 40 },
  { key: "biglose", label: "大負け", test: () => true },
];
const bucketOf = (s) => BUCKETS.find((b) => b.test(s)).key;

// 対象はランク (ソロ/フレックス) の MID だけ
const QUEUES = { SOLORANKED: "ソロ", FLEXRANKED: "フレックス" };
const POSITION = "MID";

// ランクの position の試合のうち、レーンスコアのあるもの (games と同じ新しい順)。pick でも使う
export const laneGames = (games, position) =>
  (games ?? []).filter((g) => QUEUES[g.type] && g.position === position && g.lane != null);

export function summarize(games) {
  const counts = Object.fromEntries(BUCKETS.map((b) => [b.key, 0]));
  const wins = Object.fromEntries(BUCKETS.map((b) => [b.key, 0]));
  let lane = 0;
  let win = 0;
  for (const g of games) {
    const b = bucketOf(g.lane);
    counts[b]++;
    if (g.win) wins[b]++;
    lane += g.lane;
    if (g.win) win++;
  }
  const n = games.length;
  return {
    n,
    counts,
    wins,
    avg: n ? lane / n : 0,
    winRate: n ? win / n : 0,
    laneWin: n ? (counts.bigwin + counts.win) / n : 0,
    laneLose: n ? (counts.biglose + counts.lose) / n : 0,
  };
}

const pct = (x) => `${Math.round(x * 100)}%`;

export function LolStat() {
  const { games, loading, signedIn, syncing, progress, added, error, sync } = useGameStore();
  const [champs, setChamps] = useState({});
  // チャンプ別をチャンプごとの直近 CHAMP_RECENT 試合だけで集計するか
  const [champRecent, setChampRecent] = useState(false);

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
  }, []);

  // 共通の試合データから、ランク MID でレーンスコアのある試合だけ
  const filtered = useMemo(
    () => laneGames(games, POSITION),
    [games]
  );
  const total = useMemo(() => summarize(filtered), [filtered]);
  const recent = useMemo(() => filtered.slice(0, RECENT), [filtered]);
  const recentSummary = useMemo(() => summarize(recent), [recent]);
  const byChamp = useMemo(() => {
    const m = new Map();
    for (const g of filtered) {
      if (!m.has(g.champ)) m.set(g.champ, []);
      m.get(g.champ).push(g);
    }
    // 並び順は直近表示でも通算の試合数 (games は新しい順なので先頭が直近)
    return [...m]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([id, list]) => ({
        id,
        ...summarize(champRecent ? list.slice(0, CHAMP_RECENT) : list),
      }));
  }, [filtered, champRecent]);

  return (
    <div className="lol-root">
      <main className="stat-main">
        <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL レーン戦績</h1>
        <p className="label" style={{ margin: "0 0 12px" }}>
          {RIOT_ID} · ランク MID · OP.GG Laning (14分時点の対面比較) ·{" "}
          {syncing
            ? `取得中… ${progress}試合`
            : error
              ? `エラー: ${error}`
              : loading
                ? "読み込み中…"
                : `${filtered.length}試合${added != null ? ` (+${added})` : ""} · ${
                    signedIn ? "サーバー保存" : "ローカル保存 (未ログイン)"
                  }`}
        </p>
        <div className="stat-toolbar">
          <button onClick={() => sync()} disabled={loading || syncing}>
            更新
          </button>
          <button onClick={() => sync({ all: true })} disabled={loading || syncing}>
            全部更新
          </button>
        </div>

        <section>
          <h2>全統計</h2>
          <Summary s={total} />
        </section>

        <section>
          <h2>最近{RECENT}戦</h2>
          <Summary s={recentSummary} />
          <ol className="stat-games">
            {recent.map((g) => (
              <GameRow key={g.id} g={g} champ={champs[g.champ]} opp={champs[g.opp]} />
            ))}
          </ol>
        </section>

        <section>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            チャンプ別
            <button
              className={champRecent ? "toggle-on" : ""}
              onClick={() => setChampRecent((v) => !v)}
              style={{ fontSize: 13, fontWeight: "normal", padding: "2px 8px", marginLeft: "auto" }}
            >
              直近{CHAMP_RECENT}戦
            </button>
          </h2>
          <div className="stat-table-wrap">
            <table className="stat-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>チャンプ</th>
                  <th>試合</th>
                  <th>平均</th>
                  <th style={{ textAlign: "left" }}>分布</th>
                  <th>レーン勝率</th>
                  <th>試合勝率</th>
                </tr>
              </thead>
              <tbody>
                {byChamp.map((c) => (
                  <tr key={c.id}>
                    <td style={{ textAlign: "left" }}>
                      <Champ champ={champs[c.id]} />
                    </td>
                    <td>{c.n}</td>
                    <td>{c.avg.toFixed(1)}</td>
                    <td>
                      <BucketBar counts={c.counts} small />
                    </td>
                    <td>{pct(c.laneWin)}</td>
                    <td>{pct(c.winRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

function Summary({ s }) {
  if (!s.n) return <p className="label">データなし</p>;
  return (
    <div className="stat-summary">
      <div className="stat-headline">
        <span>
          <span className="label">試合</span>
          <b>{s.n}</b>
        </span>
        <span>
          <span className="label">平均レーンスコア</span>
          <b>{s.avg.toFixed(1)}</b>
        </span>
        <span>
          <span className="label">レーン勝ち/負け</span>
          <b className="b-win">{pct(s.laneWin)}</b> / <b className="b-lose">{pct(s.laneLose)}</b>
        </span>
        <span>
          <span className="label">試合勝率</span>
          <b>{pct(s.winRate)}</b>
        </span>
      </div>
      <BucketBar counts={s.counts} />
      <table className="stat-table">
        <thead>
          <tr>
            <th />
            {BUCKETS.map((b) => (
              <th key={b.key} className={`b-${b.key}`}>
                {b.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="label">試合</td>
            {BUCKETS.map((b) => (
              <td key={b.key}>
                {s.counts[b.key]} <span className="sub">({pct(s.counts[b.key] / s.n)})</span>
              </td>
            ))}
          </tr>
          <tr>
            <td className="label">試合勝率</td>
            {BUCKETS.map((b) => (
              <td key={b.key}>
                {s.counts[b.key] ? pct(s.wins[b.key] / s.counts[b.key]) : "-"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// 5段階の割合を横積みの棒で
function BucketBar({ counts, small }) {
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className={`stat-bar${small ? " small" : ""}`}>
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

// pick 用: レーンの平均スコア・勝ち/負けの割合と分布の棒。試合がなければ何も出さない
export function LaneSummary({ s }) {
  if (!s?.n) return null;
  return (
    <div className="lane-summary" title={`ランク ${s.n}試合 · 14分時点の対面比較 (OP.GG)`}>
      <span>
        <span className="label">レーン</span>
        <b>{s.avg.toFixed(1)}</b> <b className="b-win">勝{pct(s.laneWin)}</b>{" "}
        <b className="b-lose">負{pct(s.laneLose)}</b> <span className="sub">({s.n})</span>
      </span>
      <BucketBar counts={s.counts} small />
    </div>
  );
}

export function Champ({ champ }) {
  return (
    <span className="stat-champ">
      {champ && <img src={champ.img} alt="" width={24} height={24} />}
      {champ?.name ?? "?"}
    </span>
  );
}

function GameRow({ g, champ, opp }) {
  const d = new Date(g.at);
  return (
    <li>
      <span className="sub date">
        {d.getMonth() + 1}/{d.getDate()} {String(d.getHours()).padStart(2, "0")}:
        {String(d.getMinutes()).padStart(2, "0")}
      </span>
      <Champ champ={champ} />
      <span className="stat-champ">
        <span className="sub">vs</span>
        {g.opp ? <Champ champ={opp} /> : <span className="sub">-</span>}
      </span>
      <span className="sub">{QUEUES[g.type]}</span>
      <LaneScore lane={g.lane} />
      <span className={g.win ? "res-win" : "res-lose"}>{g.win ? "勝" : "負"}</span>
    </li>
  );
}
