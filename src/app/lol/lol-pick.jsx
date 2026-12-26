"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { POOL, championId } from "./pool.mjs";
// OP.GG の対面勝率データ (同梱の初期データ。npm run fetch:lol で更新)
// ページの「勝率更新」で取り直したものは localStorage に保存して、こちらより優先する
import bundledCounters from "./counters.json";
import { fetchAllCountersFromApi } from "./opgg.mjs";
import { useLolSync } from "./use-lol-sync";
import { useReviewMemos } from "./use-review-memos";
import { fetchChampions } from "./summoner";
import { REVIEW_POSITION, ReviewNotesList, isDue, isGeneralNoteOf } from "./review-notes";
import { useGameStore } from "./games";
import { LaneSummary, laneGames, summarize } from "../lol-stat/lol-stat";
import "./lol.css";

const COUNTERS_STORAGE_KEY = "lol-pick-counters";

// チャンピオン一覧の並び順 (降順)。試合のないチャンピオンは勝率順では最後に回す
const winRate = ({ w, l }) => (w + l ? w / (w + l) : -1);
// チャンピオン一覧の「直近」で数える試合数 (ロールごと)
const RECENT_GAMES = { jg: 6 };
const recentGames = (role) => RECENT_GAMES[role] ?? 10;

const laneWinRate = ({ lane }) => (lane.n ? lane.laneWin : -1);

const LIST_SORTS = {
  games: {
    label: "試合数順",
    compare: (a, b) => b.w + b.l - (a.w + a.l) || b.w - a.w,
  },
  wins: {
    label: "勝ち数順",
    compare: (a, b) => b.w - a.w || b.w + b.l - (a.w + a.l),
  },
  rate: {
    label: "勝率順",
    compare: (a, b) => winRate(b) - winRate(a) || b.w + b.l - (a.w + a.l),
  },
  // レーンで勝った割合 (同じなら平均スコア)。レーン戦績のないものは最後、JUNGLE は試合数順になる
  lane: {
    label: "レーン勝率順",
    compare: (a, b) =>
      laneWinRate(b) - laneWinRate(a) ||
      b.lane.avg - a.lane.avg ||
      LIST_SORTS.games.compare(a, b),
  },
};

// 入力された敵チャンピオン名 (日本語 / 英語) を OP.GG の key に変換する
const normalizeName = (s) => s.toLowerCase().replace(/[\s'.・]/g, "");
function championLabel(c) {
  return `${c.ja} (${c.en})`;
}
function buildLookup(champions) {
  return new Map(
    Object.entries(champions).flatMap(([k, c]) => [
      [normalizeName(k), k],
      [normalizeName(c.en), k],
      [normalizeName(c.ja), k],
      [normalizeName(championLabel(c)), k],
    ])
  );
}
function resolveChampion(lookup, input) {
  const n = normalizeName(input || "");
  if (!n) return null;
  if (lookup.has(n)) return lookup.get(n);
  // 前方一致が1つだけならそれにする
  const hits = new Set(
    [...lookup].filter(([k]) => k.startsWith(n)).map(([, v]) => v)
  );
  return hits.size === 1 ? [...hits][0] : null;
}

// アイコン画像 (Riot Data Dragon)
const DDRAGON_VERSION = "16.22.1";
const iconUrl = (name) =>
  `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${championId(
    name
  )}.png`;

// LoLalytics のビルドページ (URL は表示名を小文字にして英字以外を除いたもの: Lee Sin → leesin)
const LOLALYTICS_LANE = { mid: "middle", jg: "jungle" };
const buildUrl = (role, name) =>
  `https://lolalytics.com/lol/${name.toLowerCase().replace(/[^a-z]/g, "")}/build/?lane=${
    LOLALYTICS_LANE[role]
  }`;

const PICK_COUNT = { mid: 5, jg: 3 };
export const ROLE_LABEL = { mid: "MID", jg: "JUNGLE" };
const STORAGE_KEY = "lol-pick";
const PICK_COOLDOWN_MS = 30 * 60 * 1000;
const formatDuration = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const key = (role, name) => `${role}:${name}`;
// ロールごとのメインメモ。以前はロール共通の "main" だけだった (MID のメモとして引き継ぐ)
const LEGACY_MAIN_MEMO_KEY = "main";
const mainMemoKey = (role) => `main:${role}`;

const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 1日の区切り (5時で日付が変わる)。ローカル時刻の YYYY-MM-DD
const DAY_START_HOUR = 5;
const dayKey = (date = new Date()) => {
  const d = new Date(date.getTime() - DAY_START_HOUR * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const newProject = (name, records = {}, picked = null) => ({
  id: genId(),
  name,
  records,
  picked,
});

export function LolPick() {
  // projects: [{ id, name, records, picked, daily, selected }]
  // records: { "mid:Orianna": { w: 3, l: 1 }, ... }
  // daily: { "2026-11-16": { w: 2, l: 1,
  //   games: [{ t: 時刻(ms), champ: "mid:Sylas", r: "w" | "l" }] }, ... }
  //   (日ごとの合計と試合ログ。games は導入前の日にはない)
  const [projects, setProjects] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  // memos: { "mid:Orianna": [{ id, text }], "main:mid": [{ id, text }], "main:jg": [...] }
  //   (プロジェクト共通の箇条書き)
  // 以前のセクション / タブ形式のデータは、編集したときに箇条書きに直す (toMemoList)
  const [memos, setMemos] = useState({});
  // 開いているメインメモのロール (null = 閉じている)
  const [mainMemoRole, setMainMemoRole] = useState(null);
  // review タブのメモ。チャンピオンは Riot の数値 ID で持っている
  // 振り返りの時期が来たメモは、メモのポップアップでアーカイブ / また3日後にできる
  const { memos: reviewMemos, update: updateReview } = useReviewMemos();
  const [champs, setChamps] = useState({});
  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
  }, []);
  // レーンの勝ち負け。lane / review と共通の保存済みの試合から (ここでは OP.GG に取りに行かない)
  // 勝敗の記録と違ってプロジェクトでは分かれない。JUNGLE はレーンがないので出さない
  const { games: savedGames, error: gamesError } = useGameStore();
  const laneByRole = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(POOL).filter((role) => role !== "jg").map((role) => {
          const byChamp = new Map();
          for (const g of laneGames(savedGames, REVIEW_POSITION[role])) {
            if (!byChamp.has(g.champ)) byChamp.set(g.champ, []);
            byChamp.get(g.champ).push(g);
          }
          return [role, byChamp];
        })
      ),
    [savedGames]
  );
  const [loaded, setLoaded] = useState(false);
  // 5時をまたいだら本日の表示を切り替える
  const [today, setToday] = useState(dayKey);
  // 対面の敵チャンピオン (入力文字列)
  const [enemy, setEnemy] = useState({ mid: "", jg: "" });
  const [historyOpen, setHistoryOpen] = useState(false);
  // チャンピオン一覧の並び順: games (試合数) / wins (勝ち数) / rate (勝率) / lane (レーン勝率)
  const [listSort, setListSort] = useState("games");
  const [listRange, setListRange] = useState("all");
  const [counters, setCounters] = useState(bundledCounters);
  // 勝率更新の進捗 ("3/23") / null = 更新中でない
  const [countersProgress, setCountersProgress] = useState(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COUNTERS_STORAGE_KEY) || "null");
      // localStorage は静的書き出し時に無いので、マウント後に読み込む
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved && saved.fetchedAt > bundledCounters.fetchedAt) setCounters(saved);
    } catch {}
  }, []);
  const refreshCounters = async () => {
    setCountersProgress("0");
    try {
      const data = await fetchAllCountersFromApi(POOL, {
        tier: bundledCounters.tier,
        onProgress: (done, total) => setCountersProgress(`${done}/${total}`),
      });
      // 今の対面に出てこないチャンピオンも敵の候補に残す
      data.champions = { ...bundledCounters.champions, ...data.champions };
      localStorage.setItem(COUNTERS_STORAGE_KEY, JSON.stringify(data));
      setCounters(data);
    } catch (e) {
      alert(`勝率を更新できませんでした: ${e.message}`);
    } finally {
      setCountersProgress(null);
    }
  };
  const lookup = useMemo(() => buildLookup(counters.champions), [counters]);
  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  // クールダウンの残り時間表示・振り返りの判定用の現在時刻 (1秒ごと)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let list = [];
    let id = null;
    let savedMemos = {};
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      if (saved.memos && typeof saved.memos === "object") savedMemos = saved.memos;
      if (Array.isArray(saved.projects)) {
        list = saved.projects;
        id = saved.currentId;
      } else if (saved.records) {
        // プロジェクト導入前のデータを最初のプロジェクトに移す
        list = [newProject("プロジェクト1", saved.records, saved.picked)];
      }
    } catch {}
    // localStorage は静的書き出し時に無いので、マウント後に読み込む
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMemos(savedMemos);
    if (!list.length) list = [newProject("プロジェクト1")];
    if (!list.some((p) => p.id === id)) id = list[0].id;
    setProjects(list);
    setCurrentId(id);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ projects, currentId, memos })
      );
    } catch {}
  }, [projects, currentId, memos, loaded]);

  // ログイン中は Supabase (lol_pick) とも同期する。localStorage は未ログイン時・オフライン用
  const syncState = useMemo(
    () => ({ projects, currentId, memos }),
    [projects, currentId, memos]
  );
  const sync = useLolSync(loaded, syncState, (data) => {
    const id = data.projects.some((p) => p.id === data.currentId)
      ? data.currentId
      : data.projects[0].id;
    setProjects(data.projects);
    setCurrentId(id);
    setMemos(data.memos && typeof data.memos === "object" ? data.memos : {});
  });

  const project = projects.find((p) => p.id === currentId);
  const records = project?.records || {};
  const picked = project?.picked || null;

  const updateProject = (patch) =>
    setProjects((list) =>
      list.map((p) =>
        p.id === currentId
          ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) }
          : p
      )
    );

  const addProject = () => {
    const name = prompt("新しいプロジェクト名", `プロジェクト${projects.length + 1}`);
    if (!name?.trim()) return;
    const p = newProject(name.trim());
    setProjects((list) => [...list, p]);
    setCurrentId(p.id);
  };
  const renameProject = () => {
    const name = prompt("プロジェクト名を変更", project.name);
    if (!name?.trim()) return;
    updateProject({ name: name.trim() });
  };
  const deleteProject = () => {
    if (projects.length <= 1) return alert("最後のプロジェクトは削除できません");
    if (!confirm(`「${project.name}」を削除しますか？記録も消えます。`)) return;
    const rest = projects.filter((p) => p.id !== currentId);
    setProjects(rest);
    setCurrentId(rest[0].id);
  };

  const getRecord = (role, name) => records[key(role, name)] || { w: 0, l: 0 };
  // 選択中のチャンピオン { mid: ["Akali", "Yone"], jg: [] }。複数選べる。勝利 +1 で解除
  // プロジェクトに保存するのでリロードしても残る
  // (以前は { mid: "Akali" } の形で1体だけ保存していた)
  const selectedOf = (sel, role) => {
    const v = sel?.[role];
    return Array.isArray(v) ? v : v ? [v] : [];
  };
  const isSelected = (role, name) =>
    selectedOf(project?.selected, role).includes(name);
  const setSelected = (role, fn) =>
    updateProject((p) => ({
      selected: { ...p.selected, [role]: fn(selectedOf(p.selected, role)) },
    }));
  // ソート用: マーク中のものを先頭に
  const markedFirst = (role, a, b) =>
    isSelected(role, b) - isSelected(role, a);
  const toggleSelect = (role, name) =>
    setSelected(role, (list) =>
      list.includes(name) ? list.filter((n) => n !== name) : [...list, name]
    );
  // 封印中のチャンピオン { mid: ["Akali"], jg: [] }。ランダム選出の対象外になる
  const isSealed = (role, name) =>
    selectedOf(project?.sealed, role).includes(name);
  const toggleSeal = (role, name) =>
    updateProject((p) => {
      const list = selectedOf(p.sealed, role);
      return {
        sealed: {
          ...p.sealed,
          [role]: list.includes(name)
            ? list.filter((n) => n !== name)
            : [...list, name],
        },
      };
    });
  const addRecord = (role, name, field, diff) => {
    if (field === "w" && diff > 0)
      setSelected(role, (list) => list.filter((n) => n !== name));
    updateProject((p) => {
      const r = p.records || {};
      const cur = r[key(role, name)] || { w: 0, l: 0 };
      const next = Math.max(0, cur[field] + diff);
      if (next === cur[field]) return {};
      const day = dayKey();
      const daily = p.daily || {};
      const d = daily[day] || { w: 0, l: 0 };
      const delta = next - cur[field];
      // 1試合ずつの記録。-1 のときは同じチャンピオン・結果の最後の1件を消す
      let gameLog = d.games || [];
      if (delta > 0)
        gameLog = [...gameLog, { t: Date.now(), champ: key(role, name), r: field }];
      else {
        const i = gameLog.findLastIndex(
          (g) => g.champ === key(role, name) && g.r === field
        );
        if (i >= 0) gameLog = gameLog.filter((_, j) => j !== i);
      }
      return {
        // 勝ち数が増えたらそのロールのランダム選出のクールダウンを解除
        ...(field === "w" && delta > 0
          ? {
              pickedAt: Object.fromEntries(
                Object.keys(PICK_COUNT).map((r) => [
                  r,
                  r === role ? null : pickedAtOf(p, r) ?? null,
                ])
              ),
            }
          : {}),
        records: { ...r, [key(role, name)]: { ...cur, [field]: next } },
        daily: {
          ...daily,
          [day]: {
            ...d,
            [field]: Math.max(0, d[field] + delta),
            games: gameLog,
          },
        },
      };
    });
  };
  // チャンピオンごとの直近 recentGames(role) 試合の勝敗 (日ごとの試合ログから集計)
  const recentRecords = {};
  if (listRange === "recent") {
    const games = Object.values(project?.daily || {})
      .flatMap((d) => d.games || [])
      .sort((a, b) => b.t - a.t);
    for (const g of games) {
      const rec = (recentRecords[g.champ] ||= { w: 0, l: 0 });
      const role = g.champ.split(":")[0];
      if (rec.w + rec.l < recentGames(role)) rec[g.r]++;
    }
  }
  // 一覧に表示・ソートに使う勝敗 (集計範囲に応じて切り替え)
  const getListRecord = (role, name) =>
    listRange === "recent"
      ? recentRecords[key(role, name)] || { w: 0, l: 0 }
      : getRecord(role, name);
  const todayRecord = project?.daily?.[today] || { w: 0, l: 0 };
  const getMemos = (role, name) => toMemoList(memos[key(role, name)]);
  const changeMemos = (role, name, next) =>
    setMemos((m) => ({ ...m, [key(role, name)]: next }));
  // チャンピオンに紐づかないメインメモ (ロールごと)
  const mainMemoOf = (role) =>
    toMemoList(
      memos[mainMemoKey(role)] ??
        (role === "mid" ? memos[LEGACY_MAIN_MEMO_KEY] : undefined)
    );
  const changeMainMemo = (role, next) =>
    setMemos((m) => {
      const out = { ...m, [mainMemoKey(role)]: next };
      if (role === "mid") delete out[LEGACY_MAIN_MEMO_KEY];
      return out;
    });
  // review のメモ (アーカイブしたもの = 把握済みは除く)
  // 自チャンプを隠したメモは一般的なメモとしてロールのメモへ、それ以外はそのチャンピオンのメモへ
  const openNotes = (reviewMemos ?? []).filter((m) => !m.archived);
  const generalNotesOf = (role) => openNotes.filter((m) => isGeneralNoteOf(m, role));
  const roles = Object.keys(POOL);
  // メモボタン・タブの件数 (自分のメモ + review の一般的なメモ。両ロールに出るものは1回だけ数える)
  const mainMemoCount = (rs) =>
    rs.reduce((n, r) => n + mainMemoOf(r).length, 0) +
    new Set(rs.flatMap((r) => generalNotesOf(r).map((m) => m.id))).size;
  // 振り返りの時期が来た一般的なメモの数 (両ロールに出るものは1回だけ数える)
  const dueGeneralCount = (rs) =>
    new Set(rs.flatMap((r) => generalNotesOf(r).filter((m) => isDue(m, now)).map((m) => m.id)))
      .size;
  const champNum = Object.fromEntries(
    Object.entries(champs).map(([n, c]) => [c.id, Number(n)])
  );
  // チャンピオンのレーン戦績。recent ならチャンピオンごとの直近 recentGames(role) 試合だけ
  const laneGamesOf = (role, name, recent) => {
    const list = laneByRole[role]?.get(champNum[championId(name)]) ?? [];
    return recent ? list.slice(0, recentGames(role)) : list;
  };
  const laneOf = (role, name, recent = false) => summarize(laneGamesOf(role, name, recent));
  const getSortRecord = (role, name) => ({
    ...getListRecord(role, name),
    lane: laneOf(role, name, listRange === "recent"),
  });
  const laneOfRole = (role, recent) =>
    summarize(POOL[role].flatMap((name) => laneGamesOf(role, name, recent)));
  const notesOf = (name) => {
    const id = champNum[championId(name)];
    return openNotes.filter((m) => !m.hide_champ && m.champ === id);
  };
  // 入力中の対面 (OP.GG の key) を Riot の数値 ID に
  const enemyNum = (role) => {
    const k = resolveChampion(lookup, enemy[role]);
    if (!k) return null;
    const en = normalizeName(counters.champions[k].en);
    const hit = Object.entries(champs).find(([, c]) => normalizeName(c.name) === en);
    return hit ? Number(hit[0]) : null;
  };
  const sumRecords = (roles, get = getRecord) => {
    const total = { w: 0, l: 0 };
    for (const role of roles)
      for (const name of POOL[role]) {
        const { w, l } = get(role, name);
        total.w += w;
        total.l += l;
      }
    return total;
  };

  // ランダム選出のクールダウン (プロジェクト・ロールごと)。そのロールで勝利 +1 すると解除
  // pickedAt: { mid: 時刻(ms), jg: 時刻(ms) } (以前は両ロール共通の数値)
  const pickedAtOf = (p, role) =>
    typeof p?.pickedAt === "number" ? p.pickedAt : p?.pickedAt?.[role];
  const pickCooldownLeft = (role) => {
    const t = pickedAtOf(project, role);
    return t ? Math.max(0, t + PICK_COOLDOWN_MS - now) : 0;
  };
  const pick = (role) => {
    if (pickCooldownLeft(role) > 0) return;
    // マーク中のチャンピオンは必ず含め、残りをランダムで埋める
    const marked = selectedOf(project.selected, role).filter((n) =>
      POOL[role].includes(n)
    );
    // 封印中のチャンピオンはランダムでは選ばない (マーク中なら残す)
    const rest = shuffle(
      POOL[role].filter((n) => !marked.includes(n) && !isSealed(role, n))
    );
    const result = [
      ...marked,
      ...rest.slice(0, Math.max(0, PICK_COUNT[role] - marked.length)),
    ];
    // クリック時に呼ばれるので render 中ではない
    // eslint-disable-next-line react-hooks/purity
    const t = Date.now();
    setNow(t);
    updateProject((p) => ({
      picked: { ...p.picked, [role]: result },
      pickedAt: Object.fromEntries(
        Object.keys(PICK_COUNT).map((r) => [
          r,
          r === role ? t : pickedAtOf(p, r) ?? null,
        ])
      ),
    }));
  };

  const resetRecords = () => {
    if (confirm(`「${project.name}」の勝敗記録をリセットしますか？`))
      updateProject({ records: {}, daily: {} });
  };

  // 全プロジェクト・メモを JSON でコピー / 貼り付けで読み込む
  // (旧 ssdh233-tools の /lol-pick からの移行は、そちらのコンソールで
  //  copy(localStorage.getItem("lol-pick")) してインポートに貼る)
  const exportData = async () => {
    const json = JSON.stringify({ projects, currentId, memos });
    try {
      await navigator.clipboard.writeText(json);
      alert("クリップボードにコピーしました");
    } catch {
      prompt("コピーしてください", json);
    }
  };
  const importData = () => {
    const text = prompt(
      "エクスポートした JSON を貼り付け (今のデータは上書きされます)"
    );
    if (!text?.trim()) return;
    try {
      const data = JSON.parse(text);
      if (!Array.isArray(data.projects) || !data.projects.length)
        throw new Error("projects がありません");
      const id = data.projects.some((p) => p.id === data.currentId)
        ? data.currentId
        : data.projects[0].id;
      setProjects(data.projects);
      setCurrentId(id);
      setMemos(data.memos && typeof data.memos === "object" ? data.memos : {});
      alert(`${data.projects.length}件のプロジェクトを読み込みました`);
    } catch (e) {
      alert(`読み込めませんでした: ${e.message}`);
    }
  };

  // 敵チャンピオンに対する勝率 (OP.GG)。
  // 敵が未入力なら BAN 推奨 (試合数 TOP10 のうち勝率ワースト2)、入力が該当なしなら null
  const getMatchup = (role, name) => {
    const all = counters.matchups[key(role, name)] || {};
    if (!enemy[role].trim()) {
      const bans = Object.entries(all)
        .sort(([, a], [, b]) => b[0] - a[0])
        .slice(0, 10)
        .sort(([, a], [, b]) => a[1] / a[0] - b[1] / b[0])
        .slice(0, 2)
        .map(([k, [play, win]]) => ({ enemy: counters.champions[k], play, win }));
      return bans.length ? { bans } : null;
    }
    const k = resolveChampion(lookup, enemy[role]);
    if (!k) return null;
    const [play, win] = all[k] || [0, 0];
    return { enemy: counters.champions[k], play, win };
  };

  if (!project) return <div className="lol-root" />;

  return (
    <div className="lol-root">
    <main style={{ maxWidth: 520, margin: "0 auto", padding: "16px 16px 32px" }}>
      <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL ランダムピック</h1>
      <p className="sync-status" style={{ margin: "0 0 20px", minHeight: "1.4em" }}>
        {sync.error
          ? `同期エラー: ${sync.error}`
          : sync.signedIn === false
            ? "未ログイン (この端末にだけ保存)"
            : !sync.synced
              ? "読み込み中…"
              : sync.saving
                ? "保存中…"
                : "Supabase に保存済み"}
      </p>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          marginBottom: 16,
        }}
      >
        <select
          className="project-select"
          value={currentId}
          onChange={(e) => setCurrentId(e.target.value)}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={addProject}>新規</button>
        <button onClick={renameProject}>名前変更</button>
        <button onClick={deleteProject}>削除</button>
        <button
          className={`memo-button main${
            roles.some((r) => generalNotesOf(r).some((m) => m.important)) ? " has-memo" : ""
          }`}
          style={{ marginLeft: "auto" }}
          onClick={() => setMainMemoRole(roles[0])}
        >
          メモ
          {mainMemoCount(roles) > 0 && ` (${mainMemoCount(roles)})`}
          <DueBadge count={dueGeneralCount(roles)} />
        </button>
      </div>
      {mainMemoRole && (
        <MemoListDialog
          // タブを替えたら入力欄をそのロールのメモで作り直す (編集は入力ごとに保存済み)
          key={mainMemoRole}
          title="メモ"
          header={
            <nav className="lol-tabs memo-tabs" role="tablist">
              {roles.map((r) => (
                <button
                  key={r}
                  role="tab"
                  aria-selected={mainMemoRole === r}
                  className={mainMemoRole === r ? "active" : undefined}
                  onClick={() => setMainMemoRole(r)}
                >
                  {ROLE_LABEL[r]}
                  {mainMemoCount([r]) > 0 && ` (${mainMemoCount([r])})`}
                  <DueBadge count={dueGeneralCount([r])} />
                </button>
              ))}
            </nav>
          }
          items={mainMemoOf(mainMemoRole)}
          onChange={(next) => changeMainMemo(mainMemoRole, next)}
          onClose={() => setMainMemoRole(null)}
        >
          <ReviewNotesList
            memos={generalNotesOf(mainMemoRole)}
            champs={champs}
            priorityOpps={[enemyNum(mainMemoRole)].filter((n) => n !== null)}
            now={now}
            onUpdate={updateReview}
          />
        </MemoListDialog>
      )}

      <div
        className="card"
        style={{
          fontSize: 18,
          marginBottom: 16,
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 24px",
        }}
      >
        <span>
          <span className="label">本日</span>
          <WinLoss record={todayRecord} />
        </span>
        <span>
          <span className="label">合計</span>
          <WinLoss record={sumRecords(Object.keys(POOL))} />
        </span>
        <button
          className="memo-button main"
          style={{ marginLeft: "auto" }}
          onClick={() => setHistoryOpen(true)}
        >
          履歴
        </button>
      </div>
      {historyOpen && (
        <HistoryDialog
          daily={project.daily || {}}
          today={today}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      <div className="card enemy-card">
        {Object.keys(POOL).map((role) => {
          const k = resolveChampion(lookup, enemy[role]);
          return (
            <label key={role} className="enemy-field">
              <span className="label">対面 {ROLE_LABEL[role]}</span>
              <input
                list="enemy-champions"
                placeholder="敵チャンピオン"
                value={enemy[role]}
                onChange={(e) =>
                  setEnemy((x) => ({ ...x, [role]: e.target.value }))
                }
              />
              {enemy[role] && (
                <button
                  className="link-button"
                  title="クリア"
                  onClick={() => setEnemy((x) => ({ ...x, [role]: "" }))}
                >
                  ×
                </button>
              )}
              {enemy[role] && !k && (
                <span className="label" style={{ marginRight: 0 }}>
                  該当なし
                </span>
              )}
            </label>
          );
        })}
        <datalist id="enemy-champions">
          {Object.values(counters.champions).map((c) => (
            <option key={c.en} value={championLabel(c)} />
          ))}
        </datalist>
        <div className="counters-info label">
          <span>
            OP.GG {counters.patch} / {counters.tier} /{" "}
            {new Date(counters.fetchedAt).toLocaleString("ja-JP", {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <button
            className="link-button"
            onClick={refreshCounters}
            disabled={countersProgress !== null}
          >
            {countersProgress !== null ? `更新中… ${countersProgress}` : "勝率更新"}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        {Object.keys(PICK_COUNT).map((role) => {
          const left = pickCooldownLeft(role);
          return (
            <button
              key={role}
              className="primary"
              onClick={() => pick(role)}
              disabled={left > 0}
              title={
                left > 0 ? "30分に1回まで。勝利を記録すると解除" : undefined
              }
              style={{ fontSize: 18, padding: "10px 16px", flex: 1 }}
            >
              {ROLE_LABEL[role]}{" "}
              {left > 0 ? formatDuration(left) : `ランダム ${PICK_COUNT[role]}`}
            </button>
          );
        })}
      </div>

      {picked &&
        Object.keys(PICK_COUNT)
          .filter((role) => Array.isArray(picked[role]))
          .map((role) => (
          <section key={role} style={{ marginTop: 20 }}>
            <h2 className="section-title">{ROLE_LABEL[role]}</h2>
            {picked[role]
              .filter((name) => POOL[role].includes(name))
              .sort(
                (a, b) =>
                  markedFirst(role, a, b) ||
                  getRecord(role, a).w - getRecord(role, b).w
              )
              .map((name) => (
                <Row
                  key={name}
                  role={role}
                  name={name}
                  record={getRecord(role, name)}
                  onAdd={(field, d) => addRecord(role, name, field, d)}
                  selected={isSelected(role, name)}
                  onToggleSelect={() => toggleSelect(role, name)}
                  sealed={isSealed(role, name)}
                  onToggleSeal={() => toggleSeal(role, name)}
                  memos={getMemos(role, name)}
                  onMemosChange={(next) => changeMemos(role, name, next)}
                  notes={notesOf(name)}
                  champs={champs}
                  enemyNum={enemyNum(role)}
                  now={now}
                  onUpdateNote={updateReview}
                  matchup={getMatchup(role, name)}
                  lane={laneOf(role, name)}
                  big
                />
              ))}
          </section>
        ))}

      <h2
        style={{
          fontSize: 18,
          margin: "40px 0 8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        チャンピオン一覧
        <button
          className={listRange === "recent" ? "toggle-on" : ""}
          onClick={() =>
            setListRange((r) => (r === "recent" ? "all" : "recent"))
          }
          style={{
            fontSize: 13,
            fontWeight: "normal",
            padding: "2px 8px",
            marginLeft: "auto",
          }}
        >
          直近 (JG 6 / 他 10試合)
        </button>
        <select
          value={listSort}
          onChange={(e) => setListSort(e.target.value)}
          style={{ fontSize: 13, fontWeight: "normal" }}
        >
          {Object.entries(LIST_SORTS).map(([k, { label }]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </h2>
      {gamesError && (
        <p className="label" style={{ margin: "0 0 8px" }}>
          レーン戦績を読み込めませんでした: {gamesError}
        </p>
      )}
      {Object.keys(POOL).map((role) => (
        <section key={role} style={{ marginBottom: 20 }}>
          <h3 className="section-title">
            <span>
              {ROLE_LABEL[role]}{" "}
              <span className="label">({POOL[role].length})</span>
            </span>
            <span style={{ fontSize: 13, fontWeight: "normal" }}>
              <WinLoss record={sumRecords([role], getListRecord)} />
            </span>
          </h3>
          <LaneSummary s={laneOfRole(role, listRange === "recent")} />
          {[...POOL[role]]
            .sort((a, b) =>
              LIST_SORTS[listSort].compare(
                getSortRecord(role, a),
                getSortRecord(role, b)
              )
            )
            .map((name) => (
              <Row
                key={name}
                role={role}
                name={name}
                record={getRecord(role, name)}
                shownRecord={getListRecord(role, name)}
                onAdd={(field, d) => addRecord(role, name, field, d)}
                selected={isSelected(role, name)}
                onToggleSelect={() => toggleSelect(role, name)}
                sealed={isSealed(role, name)}
                onToggleSeal={() => toggleSeal(role, name)}
                memos={getMemos(role, name)}
                onMemosChange={(next) => changeMemos(role, name, next)}
                notes={notesOf(name)}
                champs={champs}
                enemyNum={enemyNum(role)}
                now={now}
                onUpdateNote={updateReview}
                matchup={getMatchup(role, name)}
                lane={laneOf(role, name, listRange === "recent")}
              />
            ))}
        </section>
      ))}

      <div style={{ display: "flex", gap: 12 }}>
        <button className="link-button" onClick={exportData}>
          エクスポート
        </button>
        <button className="link-button" onClick={importData}>
          インポート
        </button>
        <button className="link-button danger" onClick={resetRecords}>
          勝敗記録リセット
        </button>
      </div>

    </main>
    </div>
  );
}

// 日ごとの勝敗履歴 (新しい日が上)。その日の試合を時刻付きで新しい順に並べる
function HistoryDialog({ daily, today, onClose }) {
  const days = Object.keys(daily)
    .filter((d) => daily[d].w + daily[d].l > 0)
    .sort()
    .reverse();
  const weekday = (d) =>
    "日月火水木金土"[new Date(`${d}T00:00:00`).getDay()];
  // 日付の行をクリックで開閉。今日だけ最初から開いておく
  const [openDays, setOpenDays] = useState(() => new Set([today]));
  const toggleDay = (d) =>
    setOpenDays((s) => {
      const next = new Set(s);
      next.has(d) ? next.delete(d) : next.add(d);
      return next;
    });

  return (
    <div
      className="overlay"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>履歴</h2>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {days.length === 0 && (
            <p style={{ color: "#666", fontSize: 14 }}>まだ記録がありません。</p>
          )}
          {days.map((d) => {
            return (
              <section key={d} className="history-day">
                <button
                  className="history-head"
                  aria-expanded={openDays.has(d)}
                  onClick={() => toggleDay(d)}
                >
                  <span>
                    <span className="history-caret">
                      {openDays.has(d) ? "▾" : "▸"}
                    </span>
                    {d.slice(5).replace("-", "/")}（{weekday(d)}）
                    {d === today && <span className="label"> 本日</span>}
                  </span>
                  <WinLoss record={daily[d]} />
                </button>
                {openDays.has(d) && daily[d].games?.length > 0 && (
                  <ol className="history-games">
                    {[...daily[d].games].reverse().map((g, i) => {
                      const [role, name] = g.champ.split(":");
                      const time = new Date(g.t).toLocaleTimeString("ja-JP", {
                        hour: "2-digit",
                        minute: "2-digit",
                      });
                      return (
                        <li key={i} className={g.r === "w" ? "game-win" : "game-loss"}>
                          <span className="label">{time}</span>
                          <img
                            src={iconUrl(name)}
                            alt=""
                            width={16}
                            height={16}
                            style={{ borderRadius: 3 }}
                          />
                          <span style={{ flex: 1 }}>
                            {name}{" "}
                            <span className="label">{ROLE_LABEL[role]}</span>
                          </span>
                          <b>{g.r === "w" ? "勝" : "負"}</b>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
        <div
          style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}
        >
          <button className="primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// 対面勝率の表示。試合数が少ないときは薄く表示する
function Matchup({ enemy, play, win, bans }) {
  if (bans)
    return (
      <div className="matchup bad">
        <span className="label">BAN推奨</span>
        {bans.map((b, i) => (
          <span key={b.enemy?.en ?? i} title={`${b.play.toLocaleString()}試合`}>
            {i > 0 && " · "}
            {b.enemy?.en ?? "?"} <b>{((b.win / b.play) * 100).toFixed(1)}%</b>
          </span>
        ))}
      </div>
    );
  if (!play)
    return <div className="matchup none">vs {enemy.ja} データなし</div>;
  const wr = (win / play) * 100;
  const tone = play < 100 ? "few" : wr >= 52 ? "good" : wr <= 48 ? "bad" : "";
  return (
    <div className={`matchup ${tone}`}>
      vs {enemy.ja} <b>{wr.toFixed(1)}%</b>{" "}
      <span className="label">({play.toLocaleString()}試合)</span>
    </div>
  );
}

function WinLoss({ record: { w, l } }) {
  const n = w + l;
  return (
    <span className="winloss">
      <b className="win">{w}勝</b> <b className="loss">{l}敗</b>
      <span className="label" style={{ marginLeft: 6 }}>
        {n ? `${n}試合 · 勝率 ${Math.round((w / n) * 100)}%` : "-"}
      </span>
    </span>
  );
}

function Row({
  role,
  name,
  record,
  // 勝敗表示に使う記録 (一覧の集計範囲)。勝 / 負カウンターは常に通算
  shownRecord,
  onAdd,
  // このチャンピオンの自分のメモ (箇条書き、ここで編集できる)
  memos,
  onMemosChange,
  // review のメモのうち、このチャンピオンのもの (自チャンプを隠していないもの)
  notes,
  champs,
  // 入力中の対面 (Riot の数値 ID)。そのまとまりをメモで先に出す
  enemyNum,
  // 振り返りの判定用の現在時刻と、review のメモを更新する関数 (アーカイブ / また3日後)
  now,
  onUpdateNote,
  selected,
  onToggleSelect,
  sealed,
  onToggleSeal,
  matchup,
  // レーン戦績 (summarize の結果)
  lane,
  big,
}) {
  const [memoOpen, setMemoOpen] = useState(false);
  const memoCount = memos.length + notes.length;
  const size = big ? 48 : 32;
  const important = notes.some((m) => m.important);
  // 振り返りの時期が来た review のメモ
  const dueCount = notes.filter((m) => isDue(m, now)).length;
  return (
    <div
      className={`champ-row${selected ? " selected" : ""}${
        sealed ? " sealed" : ""
      }`}
      style={{ fontSize: big ? 18 : 15 }}
      onClick={(e) => {
        // ボタン・リンク・メモのポップアップ内のクリックは無視
        if (e.target.closest("button, a, input, textarea, .overlay")) return;
        onToggleSelect();
      }}
    >
      <a
        href={buildUrl(role, name)}
        target="_blank"
        rel="noopener noreferrer"
        title={`${name} (LoLalytics)`}
        style={{ display: "flex" }}
      >
        <img
          src={iconUrl(name)}
          alt={name}
          width={size}
          height={size}
          style={{ borderRadius: 6 }}
        />
      </a>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div className="champ-name">{name}</div>
        <div style={{ fontSize: 12 }}>
          <WinLoss record={shownRecord || record} />
        </div>
        <LaneSummary s={lane} />
        {matchup && <Matchup {...matchup} />}
      </span>
      <Counter
        label="勝"
        kind="win"
        value={record.w}
        onAdd={(d) => onAdd("w", d)}
      />
      <Counter
        label="負"
        kind="loss"
        value={record.l}
        onAdd={(d) => onAdd("l", d)}
      />
      <MenuButton
        className={`row-more${important ? " has-memo" : ""}${dueCount ? " has-due" : ""}`}
        items={[
          {
            label: `${memoCount ? `メモ (${memoCount})` : "メモ"}${dueCount ? ` · 振り返り ${dueCount}` : ""}`,
            onClick: () => setMemoOpen(true),
          },
          {
            label: sealed ? "封印を解除" : "封印",
            onClick: onToggleSeal,
          },
        ]}
      />
      {memoOpen && (
        <MemoListDialog
          title={
            <>
              メモ<span style={{ color: "#7aa2f7" }}>（{name}）</span>
            </>
          }
          items={memos}
          onChange={onMemosChange}
          onClose={() => setMemoOpen(false)}
        >
          <ReviewNotesList
            memos={notes}
            champs={champs}
            priorityOpps={enemyNum == null ? [] : [enemyNum]}
            now={now}
            onUpdate={onUpdateNote}
          />
        </MemoListDialog>
      )}
    </div>
  );
}

// 自分のメモ (箇条書き): [{ id, text }]
// 以前の形式 (セクション [{ title, items }] やタブ { tabs }) は中身を順に並べた箇条書きにする
function toMemoList(value) {
  const fromSections = (sections) =>
    (Array.isArray(sections) ? sections : []).flatMap((s) =>
      Array.isArray(s.items)
        ? [
            ...(s.title?.trim() ? [{ id: `${s.id}-title`, text: s.title }] : []),
            ...s.items.map((m) => ({ id: m.id, text: m.text })),
          ]
        : [{ id: s.id, text: s.text }]
    );
  const list = Array.isArray(value?.tabs)
    ? value.tabs.flatMap((t) => fromSections(t.memos))
    : fromSections(value);
  return list.filter((m) => typeof m.text === "string" && m.text.trim());
}

// 振り返りの時期が来たメモの数 (メモボタン・タブに付ける)
export function DueBadge({ count }) {
  if (!count) return null;
  return (
    <span className="due-badge" title="振り返りの時期が来たレビューのメモ">
      振り返り {count}
    </span>
  );
}

// 箇条書きのメモを編集するポップアップ
// Enter で下に追加、Shift+Enter で改行、空の行で Backspace で削除
// children: 下に並べる review のメモ (振り返りのボタン以外は見るだけ)
function MemoListDialog({ title, header, items: initial, onChange, onClose, children }) {
  const [items, setItems] = useState(() =>
    initial.length ? initial : [{ id: genId(), text: "" }]
  );
  const [focusId, setFocusId] = useState(null);
  const listRef = useRef(null);

  const update = (next) => {
    setItems(next);
    onChange(next.filter((m) => m.text.trim()));
  };
  const insert = (at) => {
    const it = { id: genId(), text: "" };
    setItems((xs) => [...xs.slice(0, at), it, ...xs.slice(at)]);
    setFocusId(it.id);
  };
  const close = () => {
    const pruned = items.filter((m) => m.text.trim());
    // 開いただけ (以前の形式のまま) なら書き換えない
    if (JSON.stringify(pruned) !== JSON.stringify(initial)) onChange(pruned);
    onClose();
  };

  return (
    <div
      className="overlay"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>{title}</h2>
        {header}
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 12px" }}>
          Enter で下に追加、Shift+Enter で改行、空の行で Backspace で削除。
        </p>
        <div style={{ overflowY: "auto", flex: 1 }}>
          <ul className="memo-list" ref={listRef}>
            {items.map((m, i) => (
              <li key={m.id}>
                <AutoTextarea
                  className="memo-text"
                  placeholder="メモ"
                  autoFocus={focusId === m.id || (!focusId && i === items.length - 1)}
                  value={m.text}
                  data-memo-id={m.id}
                  onChange={(e) =>
                    update(items.map((x) => (x.id === m.id ? { ...x, text: e.target.value } : x)))
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      insert(i + 1);
                    } else if (e.key === "Backspace" && m.text === "" && items.length > 1) {
                      e.preventDefault();
                      update(items.filter((x) => x.id !== m.id));
                      focusEnd(listRef.current, items[i > 0 ? i - 1 : 1].id);
                    }
                  }}
                />
              </li>
            ))}
          </ul>
          <button className="link-button" onClick={() => insert(items.length)}>
            + メモ
          </button>
          {children}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <button className="primary" onClick={close}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// data-memo-id の入力欄にフォーカスしてカーソルを末尾に置く (再描画後に実行)
function focusEnd(root, id) {
  requestAnimationFrame(() => {
    const el = root?.querySelector(`[data-memo-id="${id}"]`);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
}

// 「⋯」ボタンとそのメニュー。items: [{ label, onClick, disabled, danger }]
export function MenuButton({ items, className = "", label = "⋯", title = "操作" }) {
  // メニューの表示位置 (ダイアログのスクロールで切れないよう fixed 配置)
  const [pos, setPos] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onPointerDown = (e) => {
      if (!ref.current?.contains(e.target)) close();
    };
    const onKeyDown = (e) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  const toggle = (e) => {
    if (pos) return setPos(null);
    const r = e.currentTarget.getBoundingClientRect();
    const menuH = items.length * 31 + 10;
    const top =
      r.bottom + 4 + menuH > window.innerHeight ? r.top - 4 - menuH : r.bottom + 4;
    setPos({
      top: Math.max(4, top),
      // 左端のボタンでもメニューが画面外に出ないようにする
      right: Math.min(window.innerWidth - r.right, window.innerWidth - 184),
    });
  };

  return (
    <span className="row-actions" ref={ref}>
      <button
        className={`more-button${pos ? " open" : ""}${
          className ? ` ${className}` : ""
        }`}
        title={title}
        onClick={toggle}
      >
        {label}
      </button>
      {pos && (
        <div className="row-menu" style={{ top: pos.top, right: pos.right }}>
          {items.map((it) => (
            <button
              key={it.label}
              className={it.danger ? "danger" : ""}
              disabled={it.disabled}
              onClick={() => {
                setPos(null);
                it.onClick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

// 内容に合わせて高さが伸びる textarea
export function AutoTextarea(props) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

function Counter({ label, kind, value, onAdd }) {
  return (
    <button
      className={`counter-plus ${kind}`}
      title="クリックで +1 / 右クリックで -1"
      onClick={() => onAdd(1)}
      onContextMenu={(e) => {
        e.preventDefault();
        onAdd(-1);
      }}
    >
      {label} {value}
    </button>
  );
}
