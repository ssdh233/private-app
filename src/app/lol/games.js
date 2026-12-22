// 自分の OP.GG の全試合。lane / review / pick の共通のデータ (Supabase の lol_stat に1つの JSON で保存)
// lane はランク MID のレーンスコアがある試合だけ、review は全部を使う
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { fetchGamePage, fetchPuuid, renewSummoner } from "./summoner";

const CACHE_KEY = "lol-stat-games-v2"; // ローカル控え (未ログイン時・旧データの移行用)
const TABLE = "lol_stat";
const MAX_PAGES = 100; // 1ページ20試合 (1回の更新で各方向これだけまで)
// 保存形式の版。これより古い (lane 用にランク MID だけ持っていた) データは全期間を取り直す
const VERSION = 3;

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

export const emptyStore = (puuid = null) => ({
  puuid,
  games: [],
  newest: null,
  oldest: null,
  complete: false,
  v: VERSION,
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
    v: d.v ?? 0,
  };
}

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
  if (!userId) return local ?? emptyStore();
  const { data, error } = await supabase.from(TABLE).select("data").maybeSingle();
  if (error) throw new Error(error.message);
  const remote = normalize(data?.data);
  if (remote) return remote;
  if (local) await saveStore(local, userId);
  return local ?? emptyStore();
}

// 保存済みデータより新しい試合だけ取る。過去がまだ途中なら古い側も埋める
// renew: 先に OP.GG に戦績の更新を頼む (終わった直後の試合も入るように)
// latestOnly: 一番新しい1試合だけ取る (newest / oldest は動かさないので、隙間は次の全部更新で埋まる)
export async function syncGames(
  store,
  onProgress = () => {},
  { renew = false, latestOnly = false } = {}
) {
  const puuid = await fetchPuuid();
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

// lane / review 用: 保存済みの試合を読み、「更新」で新しい試合を取って保存する
export function useGameStore() {
  const session = useSession();
  const userId = (supabase && session?.user.id) || null;
  const [store, setStore] = useState(null);
  const [progress, setProgress] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [added, setAdded] = useState(null);
  const [error, setError] = useState("");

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
  // 既定 (更新) は一番新しい1試合だけ。all (全部更新) は保存済みより新しい試合全部と古い側の残り
  const sync = async ({ all = false } = {}) => {
    const before = store?.games.length ?? 0;
    setSyncing(true);
    setError("");
    setAdded(null);
    setProgress(before);
    let next = null;
    try {
      next = await syncGames(store ?? emptyStore(), setProgress, {
        renew: true,
        latestOnly: !all,
      });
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

  return {
    games: store?.games ?? null,
    loading: session === undefined || (!store && !error),
    signedIn: !!userId,
    syncing,
    progress,
    added,
    error,
    sync,
  };
}
