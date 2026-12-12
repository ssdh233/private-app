"use client";

import { useEffect, useMemo, useState } from "react";
import "../lol/lol.css";
import "./lol-stat.css";

// OP.GG のレーン戦スコア (lane_score: 開始14分間に同じロールの相手をどれだけ上回ったか、自分:相手 = x:100-x)
const REGION = "jp";
const RIOT_ID = "ssdh233#midp";
const API = "https://lol-api-summoner.op.gg/api/v3";
const CACHE_KEY = "lol-stat-games-v1";
const MAX_PAGES = 100; // 1ページ20試合
const RECENT = 50;

// 自分側のスコアで判定
const BUCKETS = [
  { key: "bigwin", label: "大勝ち", test: (s) => s >= 60 },
  { key: "win", label: "勝ち", test: (s) => s >= 55 },
  { key: "even", label: "五分", test: (s) => s >= 46 },
  { key: "lose", label: "負け", test: (s) => s >= 41 },
  { key: "biglose", label: "大負け", test: () => true },
];
const bucketOf = (s) => BUCKETS.find((b) => b.test(s)).key;

const POSITION_JA = { TOP: "トップ", JUNGLE: "ジャングル", MID: "ミッド", ADC: "ADC", SUPPORT: "サポート" };
const QUEUES = [
  { key: "all", label: "全て" },
  { key: "SOLORANKED", label: "ソロランク" },
  { key: "FLEXRANKED", label: "フレックス" },
  { key: "NORMAL", label: "ノーマル" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  return res.json();
}

// 1試合を必要な項目だけに縮める。レーンスコアがない試合 (ARAM など) やリメイクは null
function compact(game, puuid) {
  const me = game.participants.find((p) => p.summoner?.puuid === puuid);
  const lane = me?.stats?.lane_score;
  if (!me || lane == null || game.is_remake) return null;
  return {
    id: game.id,
    at: game.created_at,
    type: game.game_type,
    champ: me.champion_id,
    pos: me.position,
    lane,
    win: me.stats.result === "WIN",
  };
}

function loadCache(puuid) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (c?.puuid === puuid) return c;
  } catch {}
  return { puuid, games: [], seen: [], complete: false };
}

// 新しい試合を取り、キャッシュが途中までなら過去にさかのぼって埋める
async function syncGames(onProgress) {
  const { data } = await getJson(
    `${API}/${REGION}/summoners?riot_id=${encodeURIComponent(RIOT_ID)}&hl=ja_JP`
  );
  const puuid = data?.[0]?.puuid;
  if (!puuid) throw new Error(`${RIOT_ID} が見つかりません`);

  const cache = loadCache(puuid);
  const seen = new Set(cache.seen);
  const games = [...cache.games];
  const save = () => {
    games.sort((a, b) => b.at.localeCompare(a.at));
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ...cache, games, seen: [...seen] })
    );
  };
  const page = async (endedAt) => {
    const q = new URLSearchParams({ limit: "20", game_type: "total", hl: "ja_JP" });
    if (endedAt) q.set("ended_at", endedAt);
    const res = await getJson(`${API}/${REGION}/summoners/${puuid}/games?${q}`);
    return res.data || [];
  };
  const add = (list) => {
    let fresh = 0;
    for (const g of list) {
      if (seen.has(g.id)) continue;
      seen.add(g.id);
      fresh++;
      const c = compact(g, puuid);
      if (c) games.push(c);
    }
    return fresh;
  };

  // 新しい側: 既知の試合に当たるまで
  let endedAt = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const list = await page(endedAt);
    const fresh = add(list);
    save();
    onProgress(games.length);
    if (!list.length || fresh < list.length) break;
    endedAt = list[list.length - 1].created_at;
    await sleep(300);
  }

  // 古い側: 一番古い既知の試合から、データが尽きるまで
  if (!cache.complete) {
    let oldest = games.length ? games[games.length - 1].at : endedAt;
    for (let i = 0; i < MAX_PAGES; i++) {
      games.sort((a, b) => b.at.localeCompare(a.at));
      const list = await page(oldest);
      add(list);
      save();
      onProgress(games.length);
      if (!list.length) {
        cache.complete = true;
        break;
      }
      oldest = list[list.length - 1].created_at;
      await sleep(300);
    }
  }
  save();
  return games;
}

// チャンピオン ID (数値) → 英語名と画像 (Data Dragon)
async function fetchChampions() {
  const [version] = await getJson("https://ddragon.leagueoflegends.com/api/versions.json");
  const { data } = await getJson(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`
  );
  return Object.fromEntries(
    Object.values(data).map((c) => [
      Number(c.key),
      {
        name: c.name,
        img: `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.id}.png`,
      },
    ])
  );
}

function summarize(games) {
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
  const [games, setGames] = useState(null);
  const [champs, setChamps] = useState({});
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [queue, setQueue] = useState("all");

  const runSync = () =>
    syncGames(setProgress)
      .then(setGames, (e) => setError(e.message))
      .finally(() => setLoading(false));

  const sync = () => {
    setLoading(true);
    setError("");
    runSync();
  };

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
    runSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(
    () => (games || []).filter((g) => queue === "all" || g.type === queue),
    [games, queue]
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
    return [...m].map(([id, list]) => ({ id, ...summarize(list) })).sort((a, b) => b.n - a.n);
  }, [filtered]);

  return (
    <div className="lol-root">
      <main className="stat-main">
        <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL レーン戦績</h1>
        <p className="label" style={{ margin: "0 0 12px" }}>
          {RIOT_ID} · OP.GG Laning (14分時点の対面比較) ·{" "}
          {loading
            ? `取得中… ${progress}試合`
            : error
              ? `エラー: ${error}`
              : `${games?.length ?? 0}試合`}
        </p>
        <div className="stat-toolbar">
          <select value={queue} onChange={(e) => setQueue(e.target.value)}>
            {QUEUES.map((q) => (
              <option key={q.key} value={q.key}>
                {q.label}
              </option>
            ))}
          </select>
          <button onClick={sync} disabled={loading}>
            更新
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
              <GameRow key={g.id} g={g} champ={champs[g.champ]} />
            ))}
          </ol>
        </section>

        <section>
          <h2>チャンプ別</h2>
          <div className="stat-table-wrap">
            <table className="stat-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>チャンプ</th>
                  <th>試合</th>
                  <th>平均</th>
                  {BUCKETS.map((b) => (
                    <th key={b.key} className={`b-${b.key}`}>
                      {b.label}
                    </th>
                  ))}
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
                    {BUCKETS.map((b) => (
                      <td key={b.key} className={c.counts[b.key] ? `b-${b.key}` : "zero"}>
                        {c.counts[b.key]}
                      </td>
                    ))}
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
      <div className="stat-bar">
        {BUCKETS.map((b) =>
          s.counts[b.key] ? (
            <div
              key={b.key}
              className={`bg-${b.key}`}
              style={{ flexGrow: s.counts[b.key] }}
              title={`${b.label} ${s.counts[b.key]}試合`}
            />
          ) : null
        )}
      </div>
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

function Champ({ champ }) {
  return (
    <span className="stat-champ">
      {champ && <img src={champ.img} alt="" width={24} height={24} />}
      {champ?.name ?? "?"}
    </span>
  );
}

function GameRow({ g, champ }) {
  const b = BUCKETS.find((x) => x.key === bucketOf(g.lane));
  const d = new Date(g.at);
  return (
    <li>
      <span className="sub date">
        {d.getMonth() + 1}/{d.getDate()} {String(d.getHours()).padStart(2, "0")}:
        {String(d.getMinutes()).padStart(2, "0")}
      </span>
      <Champ champ={champ} />
      <span className="sub">{POSITION_JA[g.pos] ?? g.pos}</span>
      <span className={`lane b-${b.key}`}>
        {g.lane}:{100 - g.lane} {b.label}
      </span>
      <span className={g.win ? "res-win" : "res-lose"}>{g.win ? "勝" : "負"}</span>
    </li>
  );
}
