// 自分の OP.GG の全試合。review / pick の共通のデータ (Supabase の lol_stat に1つの JSON で保存)
// 保存形式: { accounts: { [Riot ID]: アカウントごとのデータ (emptyStore の形) } }
// review は全アカウントの全試合、pick はメインのランク MID のレーンスコアがある試合だけを使う
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { RIOT_ID, RIOT_IDS, fetchGamePage, fetchPuuid, renewSummoner } from "./summoner";

const CACHE_KEY = "lol-stat-games-v2"; // ローカル控え (未ログイン時・旧データの移行用)
const TABLE = "lol_stat";
const MAX_PAGES = 100; // 1ページ20試合 (1回の更新で各方向これだけまで)
// 保存形式の版。これより古い (以前の lane タブ用にランク MID だけ持っていた) データは全期間を取り直す
const VERSION = 3;

const NO_GAMES = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const time = (iso) => Date.parse(iso);

const POSITION_ORDER = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
const positionOrder = (p) => {
  const i = POSITION_ORDER.indexOf(p);
  return i < 0 ? POSITION_ORDER.length : i;
};

// 1試合を必要な項目だけに縮める。リメイクは null
export function compact(game, puuid) {
  const me = game.participants.find((p) => p.summoner?.puuid === puuid);
  if (!me || game.is_remake) return null;
  // 対面: 相手チームで同じポジションのチャンピオン (ARAM などポジションなしは null)
  const opp =
    me.position &&
    game.participants.find((p) => p.team_key !== me.team_key && p.position === me.position);
  return {
    id: game.id,
    at: game.created_at,
    type: game.game_type,
    length: game.game_length_second,
    position: me.position || null,
    champ: me.champion_id,
    opp: opp?.champion_id ?? null,
    // 相手チームの5人 (TOP → SUP の順)。review のメモで対面を選び直すのに使う
    // これを入れる前に保存した試合にはない (取り直さない)
    enemies: game.participants
      .filter((p) => p.team_key !== me.team_key)
      .sort((a, b) => positionOrder(a.position) - positionOrder(b.position))
      .map((p) => p.champion_id),
    kda: `${me.stats.kill}/${me.stats.death}/${me.stats.assist}`,
    // OP.GG のレーン戦スコア (開始14分間の対面比較、自分:相手 = x:100-x)。ないものは null
    lane: me.stats.lane_score ?? null,
    win: me.stats.result === "WIN",
  };
}

// 1アカウント分のデータ
export const emptyStore = (puuid = null) => ({
  puuid,
  games: [],
  newest: null,
  oldest: null,
  complete: false,
  v: VERSION,
});

// 旧形式 ({ games, seen, complete }) も読めるように newest / oldest を補う
function normalizeAccount(d) {
  if (!d || !Array.isArray(d.games)) return null;
  const ats = d.games.map((g) => g.at).sort((a, b) => time(a) - time(b));
  return {
    puuid: d.puuid ?? null,
    games: d.games,
    newest: d.newest ?? ats[ats.length - 1] ?? null,
    oldest: d.oldest ?? ats[0] ?? null,
    complete: !!d.complete,
    v: d.v ?? 0,
  };
}

// アカウントを分ける前のデータ ({ games, … }) はメインのものとして読む
function normalize(d) {
  const saved = d?.accounts ?? { [RIOT_ID]: d };
  const accounts = Object.fromEntries(
    Object.entries(saved)
      .map(([riotId, a]) => [riotId, normalizeAccount(a)])
      .filter(([, a]) => a)
  );
  return Object.keys(accounts).length > 0 ? { accounts } : null;
}

// 全アカウントの試合を1つにまとめる (新しい順)
const mergeGames = (store) =>
  RIOT_IDS.flatMap((id) => store.accounts[id]?.games ?? []).sort((a, b) => time(b.at) - time(a.at));

function loadLocal() {
  try {
    return normalize(JSON.parse(localStorage.getItem(CACHE_KEY)));
  } catch {
    return null;
  }
}

export async function saveStore(d, userId) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  if (!userId) return;
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: userId, data: d, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ログイン中はサーバー (lol_stat) が正。サーバーが空ならローカルの控えを上げる
export async function loadStore(userId) {
  const local = loadLocal();
  if (!userId) return local ?? { accounts: {} };
  const { data, error } = await supabase.from(TABLE).select("data").maybeSingle();
  if (error) throw new Error(error.message);
  const remote = normalize(data?.data);
  if (remote) return remote;
  if (local) await saveStore(local, userId);
  return local ?? { accounts: {} };
}

// 1アカウント分: 保存済みデータより新しい試合だけ取る。過去がまだ途中なら古い側も埋める
// renew: 先に OP.GG に戦績の更新を頼む (終わった直後の試合も入るように)
// latestOnly: 一番新しい1試合だけ取る (newest / oldest は動かさないので、隙間は次の全部更新で埋まる)
export async function syncGames(
  riotId,
  store,
  onProgress = () => {},
  { renew = false, latestOnly = false } = {}
) {
  const puuid = await fetchPuuid(riotId);
  if (renew) await renewSummoner(puuid);

  const d =
    store.puuid === puuid && store.v === VERSION
      ? { ...store, games: [...store.games] }
      : emptyStore(puuid);
  const ids = new Set(d.games.map((g) => g.id));
  const page = (endedAt) => fetchGamePage(puuid, endedAt);
  const add = (g) => {
    if (ids.has(g.id)) return;
    ids.add(g.id);
    const c = compact(g, puuid);
    if (c) d.games.push(c);
  };
  const done = () => {
    d.games.sort((a, b) => time(b.at) - time(a.at));
    return d;
  };

  if (latestOnly) {
    (await fetchGamePage(puuid, "", 1)).forEach(add);
    onProgress(d.games.length);
    return done();
  }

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

// 全アカウントを取る。失敗したアカウントは取れた分まで (なければ元のまま) にして、他は進める
async function syncAll(store, onProgress, options) {
  const accounts = { ...store.accounts };
  const counts = Object.fromEntries(RIOT_IDS.map((id) => [id, accounts[id]?.games.length ?? 0]));
  const errors = [];
  let changed = false;
  await Promise.all(
    RIOT_IDS.map(async (id) => {
      const progress = (n) => {
        counts[id] = n;
        onProgress(Object.values(counts).reduce((a, b) => a + b, 0));
      };
      try {
        accounts[id] = await syncGames(id, accounts[id] ?? emptyStore(), progress, options);
        changed = true;
      } catch (e) {
        if (e.partial) {
          accounts[id] = e.partial;
          changed = true;
        }
        errors.push(`${id}: ${e.message}`);
      }
    })
  );
  // 1つも取れなかったら store は null (保存しない)
  return { store: changed ? { accounts } : null, error: errors.join(" / ") };
}

// review / pick 用: 保存済みの試合を読み、「更新」で新しい試合を取って保存する
export function useGameStore() {
  const session = useSession();
  const userId = (supabase && session?.user.id) || null;
  const [store, setStore] = useState(null);
  const [progress, setProgress] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const games = useMemo(() => (store ? mergeGames(store) : null), [store]);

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

  // OP.GG に更新を頼んでから試合を取って保存
  // 既定 (更新) はアカウントごとに一番新しい1試合だけ。all (全部更新) は保存済みより新しい試合全部と古い側の残り
  const sync = async ({ all = false } = {}) => {
    setSyncing(true);
    setError("");
    setProgress(games?.length ?? 0);
    const { store: next, error: syncError } = await syncAll(
      store ?? { accounts: {} },
      setProgress,
      { renew: true, latestOnly: !all }
    );
    setError(syncError);
    if (next) {
      setStore(next);
      try {
        await saveStore(next, userId);
      } catch (e) {
        setError(`保存失敗: ${e.message}`);
      }
    }
    setSyncing(false);
  };

  return {
    games, // 全アカウント
    mainGames: store ? (store.accounts[RIOT_ID]?.games ?? NO_GAMES) : null, // メインだけ
    loading: session === undefined || (!store && !error),
    syncing,
    progress,
    error,
    sync,
  };
}
