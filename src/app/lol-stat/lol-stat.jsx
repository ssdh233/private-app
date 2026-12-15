"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import "../lol/lol.css";
import "./lol-stat.css";

// OP.GG のレーン戦スコア (lane_score: 開始14分間に同じロールの相手をどれだけ上回ったか、自分:相手 = x:100-x)
const REGION = "jp";
const RIOT_ID = "ssdh233#midp";
const API = "https://lol-api-summoner.op.gg/api/v3";
const CACHE_KEY = "lol-stat-games-v2"; // ローカル控え (未ログイン時・旧データの移行用)
const TABLE = "lol_stat";
const MAX_PAGES = 100; // 1ページ20試合 (1回の更新で各方向これだけまで)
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  return res.json();
}

// 1試合を必要な項目だけに縮める。ランク MID 以外、レーンスコアなし、リメイクは null
function compact(game, puuid) {
  const me = game.participants.find((p) => p.summoner?.puuid === puuid);
  const lane = me?.stats?.lane_score;
  if (!me || lane == null || game.is_remake) return null;
  if (!QUEUES[game.game_type] || me.position !== POSITION) return null;
  // 対面: 相手チームで同じポジションのチャンピオン
  const opp = game.participants.find(
    (p) => p.team_key !== me.team_key && p.position === POSITION
  );
  return {
    id: game.id,
    at: game.created_at,
    type: game.game_type,
    champ: me.champion_id,
    opp: opp?.champion_id ?? null,
    lane,
    win: me.stats.result === "WIN",
  };
}

const time = (iso) => Date.parse(iso);
// opp: 対面チャンピオン (games[].opp) を取る版で取り直したか
const empty = (puuid = null) => ({
  puuid,
  games: [],
  newest: null,
  oldest: null,
  complete: false,
  opp: true,
});

// 旧形式 ({ games, seen, complete }) も読めるように newest / oldest を補う
function normalize(d) {
  if (!d || !Array.isArray(d.games)) return null;
  const ats = d.games.map((g) => g.at).sort((a, b) => time(a) - time(b));
  return {
    puuid: d.puuid ?? null,
    games: d.games,
    newest: d.newest ?? ats[ats.length - 1] ?? null,
    oldest: d.oldest ?? ats[0] ?? null,
    complete: !!d.complete,
    opp: !!d.opp,
  };
}

function loadLocal() {
  try {
    return normalize(JSON.parse(localStorage.getItem(CACHE_KEY)));
  } catch {
    return null;
  }
}

async function saveStore(d, userId) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  if (!userId) return;
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: userId, data: d, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ログイン中はサーバー (lol_stat) が正。サーバーが空ならローカルの控えを上げる
async function loadStore(userId) {
  const local = loadLocal();
  if (!userId) return local ?? empty();
  const { data, error } = await supabase.from(TABLE).select("data").maybeSingle();
  if (error) throw new Error(error.message);
  const remote = normalize(data?.data);
  if (remote) return remote;
  if (local) await saveStore(local, userId);
  return local ?? empty();
}

// 保存済みデータより新しい試合だけ取る。過去がまだ途中なら古い側も埋める
async function syncGames(store, onProgress) {
  const { data } = await getJson(
    `${API}/${REGION}/summoners?riot_id=${encodeURIComponent(RIOT_ID)}&hl=ja_JP`
  );
  const puuid = data?.[0]?.puuid;
  if (!puuid) throw new Error(`${RIOT_ID} が見つかりません`);

  const d = store.puuid === puuid ? { ...store, games: [...store.games] } : empty(puuid);
  // 対面を持たない旧データは、一度だけ全期間を取り直して対面を埋める
  if (!d.opp) Object.assign(d, { newest: null, oldest: null, complete: false, opp: true });
  const ids = new Map(d.games.map((g, i) => [g.id, i]));
  const page = async (endedAt) => {
    const q = new URLSearchParams({ limit: "20", game_type: "total", hl: "ja_JP" });
    if (endedAt) q.set("ended_at", endedAt);
    const res = await getJson(`${API}/${REGION}/summoners/${puuid}/games?${q}`);
    return res.data || [];
  };
  const add = (g) => {
    const i = ids.get(g.id);
    if (i != null) {
      // 取り直し中: 対面のない保存済み試合を置き換える
      if (i >= 0 && !("opp" in d.games[i])) {
        const c = compact(g, puuid);
        if (c) d.games[i] = c;
      }
      return;
    }
    const c = compact(g, puuid);
    ids.set(g.id, c ? d.games.length : -1);
    if (c) d.games.push(c);
  };
  const done = () => {
    d.games.sort((a, b) => time(b.at) - time(a.at));
    return d;
  };

  try {
    // 新しい側: 保存済みの一番新しい試合に届くまで
    const known = d.newest ? time(d.newest) : -Infinity;
    let newest = d.newest;
    let endedAt = "";
    let reached = false;
    for (let i = 0; i < MAX_PAGES && !reached; i++) {
      const list = await page(endedAt);
      if (!list.length) {
        reached = true;
        if (!d.newest) d.complete = true; // 初回で全部取り切った
        break;
      }
      for (const g of list) {
        if (time(g.created_at) <= known) {
          reached = true;
          break;
        }
        add(g);
        if (!newest || time(g.created_at) > time(newest)) newest = g.created_at;
        if (!d.oldest || time(g.created_at) < time(d.oldest)) d.oldest = g.created_at;
      }
      onProgress(d.games.length);
      endedAt = list[list.length - 1].created_at;
      if (!reached) await sleep(300);
    }
    // 途中で止まると隙間ができるので、届いたとき (初回は常に) だけ newest を進める
    if (reached || !d.newest) d.newest = newest;

    // 古い側: 一番古い取得済み試合から、データが尽きるまで
    for (let i = 0; i < MAX_PAGES && !d.complete && d.oldest; i++) {
      const list = await page(d.oldest);
      if (!list.length) {
        d.complete = true;
        break;
      }
      list.forEach(add);
      d.oldest = list[list.length - 1].created_at;
      onProgress(d.games.length);
      await sleep(300);
    }
  } catch (e) {
    e.partial = done();
    throw e;
  }
  return done();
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
  const session = useSession();
  const userId = (supabase && session?.user.id) || null;
  const [store, setStore] = useState(null);
  const [champs, setChamps] = useState({});
  const [progress, setProgress] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [added, setAdded] = useState(null);
  const [error, setError] = useState("");
  // チャンプ別をチャンプごとの直近 CHAMP_RECENT 試合だけで集計するか
  const [champRecent, setChampRecent] = useState(false);
  const games = store?.games ?? null;
  const loading = session === undefined || (!store && !error);

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
  }, []);

  // 開いたときは保存済みデータを読むだけ (OP.GG には行かない)
  useEffect(() => {
    if (session === undefined) return;
    let cancelled = false;
    loadStore(userId).then(
      (d) => !cancelled && setStore(d),
      (e) => !cancelled && setError(e.message)
    );
    return () => {
      cancelled = true;
    };
  }, [session, userId]);

  // 更新: 保存済みより新しい試合だけ OP.GG から取って保存
  const sync = async () => {
    const before = store?.games.length ?? 0;
    setSyncing(true);
    setError("");
    setAdded(null);
    setProgress(before);
    let next = null;
    try {
      next = await syncGames(store ?? empty(), setProgress);
    } catch (e) {
      next = e.partial ?? null;
      setError(e.message);
    }
    if (next) {
      setStore(next);
      setAdded(next.games.length - before);
      try {
        await saveStore(next, userId);
      } catch (e) {
        setError(`保存失敗: ${e.message}`);
      }
    }
    setSyncing(false);
  };

  const filtered = useMemo(() => games || [], [games]);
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
                : `${games.length}試合${added != null ? ` (+${added})` : ""} · ${
                    userId ? "サーバー保存" : "ローカル保存 (未ログイン)"
                  }`}
        </p>
        <div className="stat-toolbar">
          <button onClick={sync} disabled={loading || syncing}>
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

function Champ({ champ }) {
  return (
    <span className="stat-champ">
      {champ && <img src={champ.img} alt="" width={24} height={24} />}
      {champ?.name ?? "?"}
    </span>
  );
}

function GameRow({ g, champ, opp }) {
  const b = BUCKETS.find((x) => x.key === bucketOf(g.lane));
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
      <span className={`lane b-${b.key}`}>
        {g.lane}:{100 - g.lane} {b.label}
      </span>
      <span className={g.win ? "res-win" : "res-lose"}>{g.win ? "勝" : "負"}</span>
    </li>
  );
}
