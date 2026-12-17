"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { POOL, championId, OPGG_POSITION } from "./pool.mjs";
// OP.GG の対面勝率データ (npm run fetch:lol で更新)
import counters from "./counters.json";
import { useLolSync } from "./use-lol-sync";
import "./lol.css";

// チャンピオン一覧の並び順 (降順)。試合のないチャンピオンは勝率順では最後に回す
const winRate = ({ w, l }) => (w + l ? w / (w + l) : -1);
// チャンピオン一覧の「直近」で数える試合数 (ロールごと)
const RECENT_GAMES = { jg: 6 };
const recentGames = (role) => RECENT_GAMES[role] ?? 10;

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

// OP.GG のビルドページ
const opggUrl = (role, name) =>
  `https://op.gg/lol/champions/${championId(name).toLowerCase()}/build/${
    OPGG_POSITION[role]
  }`;

const PICK_COUNT = { mid: 5, jg: 3 };
const ROLE_LABEL = { mid: "MID", jg: "JUNGLE" };
const STORAGE_KEY = "lol-pick";
const PICK_COOLDOWN_MS = 30 * 60 * 1000;
const formatDuration = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const key = (role, name) => `${role}:${name}`;
const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const MAIN_MEMO_KEY = "main";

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
  // memos: { "mid:Orianna": [{ id, title, items: [{ id, text, resolved }] }] } (プロジェクト共通)
  const [memos, setMemos] = useState({});
  const [mainMemoOpen, setMainMemoOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // 5時をまたいだら本日の表示を切り替える
  const [today, setToday] = useState(dayKey);
  // 対面の敵チャンピオン (入力文字列)
  const [enemy, setEnemy] = useState({ mid: "", jg: "" });
  const [historyOpen, setHistoryOpen] = useState(false);
  // チャンピオン一覧の並び順: games (試合数) / wins (勝ち数) / rate (勝率)
  const [listSort, setListSort] = useState("games");
  const [listRange, setListRange] = useState("all");
  const lookup = useMemo(() => buildLookup(counters.champions), []);
  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  // クールダウンの残り時間表示用の現在時刻 (1秒ごと)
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
  const getMemos = (role, name) => memos[key(role, name)] || [];
  const changeMemos = (role, name, next) =>
    setMemos((m) => ({ ...m, [key(role, name)]: next }));
  // チャンピオンに紐づかないメインメモ (プロジェクト共通、タブあり)
  const mainMemo = memos[MAIN_MEMO_KEY];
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
      <p className="sync-status" style={{ margin: "0 0 20px" }}>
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
            normalizeMainMemo(mainMemo).tabs.some((t) => countUrgent(t.memos))
              ? " has-memo"
              : ""
          }`}
          style={{ marginLeft: "auto" }}
          onClick={() => setMainMemoOpen(true)}
        >
          メモ
        </button>
      </div>
      {mainMemoOpen && (
        <MainMemoDialog
          value={mainMemo}
          onChange={(next) =>
            setMemos((m) => ({ ...m, [MAIN_MEMO_KEY]: next }))
          }
          onClose={() => setMainMemoOpen(false)}
        />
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
                  matchup={getMatchup(role, name)}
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
          {[...POOL[role]]
            .sort((a, b) =>
              LIST_SORTS[listSort].compare(
                getListRecord(role, a),
                getListRecord(role, b)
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
                matchup={getMatchup(role, name)}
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
  memos,
  onMemosChange,
  selected,
  onToggleSelect,
  sealed,
  onToggleSeal,
  matchup,
  big,
}) {
  const [open, setOpen] = useState(false);
  const size = big ? 48 : 32;
  const unresolved = countUrgent(memos);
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
        href={opggUrl(role, name)}
        target="_blank"
        rel="noopener noreferrer"
        title={`${name} (OP.GG)`}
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
        className={`row-more${unresolved ? " has-memo" : ""}`}
        items={[
          {
            label: unresolved ? `メモ (${unresolved})` : "メモ",
            onClick: () => setOpen(true),
          },
          {
            label: sealed ? "封印を解除" : "封印",
            onClick: onToggleSeal,
          },
        ]}
      />
      {open && (
        <MemoDialog
          name={name}
          memos={memos}
          onChange={onMemosChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

// memos の形式: [{ id, title, items: [{ id, text, resolved }] }]
// 旧形式 ([{ id, text, resolved }]) はタイトルなしの1セクションとして扱う
function normalizeMemos(memos) {
  if (!Array.isArray(memos) || !memos.length) return [];
  if (memos.every((s) => Array.isArray(s.items))) return memos;
  return [
    {
      id: "legacy",
      title: "",
      items: memos.filter((m) => !Array.isArray(m.items)),
    },
  ];
}

// 重要セクションにあるアーカイブされていないメモの数
// (互換のため旧フィールド名 resolved をアーカイブ扱いにしている)
function countUrgent(memos) {
  return normalizeMemos(memos).reduce(
    (n, s) => n + (s.urgent ? s.items.filter((m) => !m.resolved).length : 0),
    0
  );
}

// セクション分けしたメモのポップアップ。アーカイブしたメモは切り替えで表示する
function MemoDialog({ name, title, header, memos, onChange, onClose }) {
  const sections = normalizeMemos(memos);
  // 追加した行にフォーカスを移す
  const [focusId, setFocusId] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const isVisible = (m) => showArchived || !m.resolved;
  const archivedCount = sections.reduce(
    (n, s) => n + s.items.filter((m) => m.resolved).length,
    0
  );

  const newItem = () => ({ id: genId(), text: "", resolved: false });
  const mapSection = (si, f) =>
    onChange(sections.map((s, i) => (i === si ? f(s) : s)));

  const insertSection = (at) => {
    const s = { id: genId(), title: "", items: [] };
    onChange([...sections.slice(0, at), s, ...sections.slice(at)]);
    setFocusId(s.id);
  };
  const moveSection = (si, d) => {
    const j = si + d;
    if (j < 0 || j >= sections.length) return;
    const next = [...sections];
    [next[si], next[j]] = [next[j], next[si]];
    onChange(next);
  };
  const removeSection = (si) => {
    const s = sections[si];
    if (
      s.items.some((m) => m.text.trim()) &&
      !confirm(`セクション「${s.title || "タイトルなし"}」を削除しますか？`)
    )
      return;
    onChange(sections.filter((_, i) => i !== si));
  };

  const insertItem = (si, at) => {
    const it = newItem();
    mapSection(si, (s) => ({
      ...s,
      items: [...s.items.slice(0, at), it, ...s.items.slice(at)],
    }));
    setFocusId(it.id);
  };
  const patchItem = (si, id, p) =>
    mapSection(si, (s) => ({
      ...s,
      items: s.items.map((m) => (m.id === id ? { ...m, ...p } : m)),
    }));
  const removeItem = (si, id) =>
    mapSection(si, (s) => ({ ...s, items: s.items.filter((m) => m.id !== id) }));
  // 表示中の隣のメモと入れ替える。セクションの端を越えたら隣のセクションへ移す
  const moveItem = (si, id, d) => {
    const next = sections.map((s) => ({ ...s, items: [...s.items] }));
    const items = next[si].items;
    const visible = items.filter(isVisible);
    const neighbor = visible[visible.findIndex((m) => m.id === id) + d];
    const it = items.splice(
      items.findIndex((m) => m.id === id),
      1
    )[0];
    if (neighbor) {
      const ni = items.indexOf(neighbor);
      items.splice(d < 0 ? ni : ni + 1, 0, it);
    } else if (d < 0 && si > 0) next[si - 1].items.push(it);
    else if (d > 0 && si < next.length - 1) next[si + 1].items.unshift(it);
    else return;
    onChange(next);
  };

  // 閉じるときに空のメモ・空のセクションを片付ける
  const close = () => {
    const pruned = sections
      .map((s) => ({ ...s, items: s.items.filter((m) => m.text.trim()) }))
      .filter((s) => s.title.trim() || s.items.length);
    if (JSON.stringify(pruned) !== JSON.stringify(sections)) onChange(pruned);
    onClose();
  };

  const lastSi = sections.length - 1;

  return (
    <div
      className="overlay"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
          {title || (
            <>
              メモ<span style={{ color: "#7aa2f7" }}>（{name}）</span>
            </>
          )}
        </h2>
        {header}
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 12px" }}>
          Enter で下にメモを追加、Shift+Enter で改行。
        </p>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {sections.length === 0 && (
            <p style={{ color: "#666", fontSize: 14 }}>メモはまだありません。</p>
          )}
          {sections.map((s, si) => (
            <section
              key={s.id}
              className={`memo-section${s.urgent ? " urgent" : ""}`}
            >
              <div className="memo-row">
                {s.urgent && <span className="urgent-badge">重要</span>}
                <input
                  className="memo-title"
                  data-memo-id={s.id}
                  placeholder="セクション名"
                  autoFocus={focusId === s.id}
                  value={s.title}
                  onChange={(e) =>
                    mapSection(si, (x) => ({ ...x, title: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      insertItem(si, 0);
                    }
                  }}
                />
                <RowActions
                  label="セクション"
                  upDisabled={si === 0}
                  downDisabled={si === lastSi}
                  onUp={() => moveSection(si, -1)}
                  onDown={() => moveSection(si, 1)}
                  onAddAbove={() => insertSection(si)}
                  onAddBelow={() => insertSection(si + 1)}
                  onDelete={() => removeSection(si)}
                  urgent={!!s.urgent}
                  onToggleUrgent={() =>
                    mapSection(si, (x) => ({ ...x, urgent: !x.urgent }))
                  }
                />
              </div>
              <ul className="memo-list">
                {s.items.map((m, ii) => {
                  if (!isVisible(m)) return null;
                  const visible = s.items.filter(isVisible);
                  const vi = visible.indexOf(m);
                  return (
                    <li
                      key={m.id}
                      className={`memo-row${m.resolved ? " archived" : ""}`}
                    >
                      <AutoTextarea
                        className="memo-text"
                        placeholder="メモ"
                        autoFocus={focusId === m.id}
                        value={m.text}
                        onChange={(e) =>
                          patchItem(si, m.id, { text: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            !e.shiftKey &&
                            !e.nativeEvent.isComposing
                          ) {
                            e.preventDefault();
                            insertItem(si, ii + 1);
                          } else if (
                            e.key === "Backspace" &&
                            m.text === "" &&
                            !e.nativeEvent.isComposing
                          ) {
                            // 空のメモで Backspace → 削除して直前の行の末尾へ
                            e.preventDefault();
                            const prev = vi > 0 ? visible[vi - 1].id : s.id;
                            removeItem(si, m.id);
                            focusEnd(e.currentTarget.closest(".dialog"), prev);
                          }
                        }}
                        data-memo-id={m.id}
                      />
                      <RowActions
                        label="メモ"
                        upDisabled={si === 0 && vi === 0}
                        downDisabled={si === lastSi && vi === visible.length - 1}
                        onUp={() => moveItem(si, m.id, -1)}
                        onDown={() => moveItem(si, m.id, 1)}
                        onAddAbove={() => insertItem(si, ii)}
                        onAddBelow={() => insertItem(si, ii + 1)}
                        onDelete={() => removeItem(si, m.id)}
                        archived={!!m.resolved}
                        onArchive={() =>
                          patchItem(si, m.id, { resolved: !m.resolved })
                        }
                      />
                    </li>
                  );
                })}
              </ul>
              {/* メモがあるときは「下に追加」で足りるので空のときだけ出す */}
              {!s.items.some(isVisible) && (
                <button
                  className="link-button"
                  style={{ marginLeft: 18 }}
                  onClick={() => insertItem(si, 0)}
                >
                  + メモ
                </button>
              )}
            </section>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 16,
          }}
        >
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className={showArchived ? "toggle-on" : ""}
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? "アーカイブを隠す" : "アーカイブを表示"}
              {archivedCount > 0 && ` (${archivedCount})`}
            </button>
            <button onClick={() => insertSection(sections.length)}>
              + セクション
            </button>
          </div>
          <button className="primary" onClick={close}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// メインメモ: { tabs: [{ id, name, memos }], currentTab }
// 旧形式 (セクションの配列) は1つ目のタブに入れる
function normalizeMainMemo(value) {
  if (value && Array.isArray(value.tabs) && value.tabs.length) return value;
  return {
    tabs: [
      { id: "default", name: "メモ", memos: Array.isArray(value) ? value : [] },
    ],
    currentTab: "default",
  };
}

function MainMemoDialog({ value, onChange, onClose }) {
  const { tabs, currentTab } = normalizeMainMemo(value);
  const ti = Math.max(
    0,
    tabs.findIndex((t) => t.id === currentTab)
  );
  const tab = tabs[ti];
  const set = (nextTabs, cur = tab.id) =>
    onChange({ tabs: nextTabs, currentTab: cur });

  const addTab = () => {
    const name = prompt("タブ名", `タブ${tabs.length + 1}`)?.trim();
    if (!name) return;
    const t = { id: genId(), name, memos: [] };
    set([...tabs.slice(0, ti + 1), t, ...tabs.slice(ti + 1)], t.id);
  };
  const renameTab = () => {
    const name = prompt("タブ名", tab.name)?.trim();
    if (!name) return;
    set(tabs.map((t, i) => (i === ti ? { ...t, name } : t)));
  };
  const moveTab = (d) => {
    const j = ti + d;
    if (j < 0 || j >= tabs.length) return;
    const next = [...tabs];
    [next[ti], next[j]] = [next[j], next[ti]];
    set(next);
  };
  const deleteTab = () => {
    if (tabs.length === 1) return;
    if (
      normalizeMemos(tab.memos).length &&
      !confirm(`タブ「${tab.name}」を削除しますか？`)
    )
      return;
    const next = tabs.filter((_, i) => i !== ti);
    set(next, next[Math.min(ti, next.length - 1)].id);
  };

  return (
    <MemoDialog
      title="メモ"
      header={
        <div className="tab-bar">
          {tabs.map((t, i) => (
            <div
              key={t.id}
              className={`tab${i === ti ? " active" : ""}${
                countUrgent(t.memos) ? " urgent" : ""
              }`}
            >
              <button
                className="tab-name"
                title={i === ti ? "ダブルクリックで名前変更" : undefined}
                onClick={() => set(tabs, t.id)}
                onDoubleClick={i === ti ? renameTab : undefined}
              >
                {t.name}
              </button>
              {i === ti && (
                <MenuButton
                  items={[
                    { label: "✎ 名前変更", onClick: renameTab },
                    {
                      label: "← 左へ移動",
                      onClick: () => moveTab(-1),
                      disabled: ti === 0,
                    },
                    {
                      label: "→ 右へ移動",
                      onClick: () => moveTab(1),
                      disabled: ti === tabs.length - 1,
                    },
                    {
                      label: "× 削除",
                      onClick: deleteTab,
                      disabled: tabs.length === 1,
                      danger: true,
                    },
                  ]}
                />
              )}
            </div>
          ))}
          <button className="tab-add" title="タブを追加" onClick={addTab}>
            ＋
          </button>
        </div>
      }
      memos={tab.memos}
      onChange={(m) =>
        set(tabs.map((t, i) => (i === ti ? { ...t, memos: m } : t)))
      }
      onClose={onClose}
    />
  );
}

// 行ごとの操作ボタン (上下移動 / 上下に追加 / 重要 / アーカイブ / 削除)
function RowActions({
  label,
  upDisabled,
  downDisabled,
  onUp,
  onDown,
  onAddAbove,
  onAddBelow,
  onDelete,
  archived,
  onArchive,
  urgent,
  onToggleUrgent,
}) {
  const items = [
    { label: "↑ 上へ移動", onClick: onUp, disabled: upDisabled },
    { label: "↓ 下へ移動", onClick: onDown, disabled: downDisabled },
    { label: `＋ 上に${label}を追加`, onClick: onAddAbove },
    { label: `＋ 下に${label}を追加`, onClick: onAddBelow },
  ];
  if (onToggleUrgent)
    items.push({
      label: urgent ? "! 重要を解除" : "! 重要にする",
      onClick: onToggleUrgent,
    });
  if (onArchive)
    items.push({
      label: archived ? "↩ アーカイブから戻す" : "□ アーカイブ",
      onClick: onArchive,
    });
  items.push({ label: "× 削除", onClick: onDelete, danger: true });
  return <MenuButton items={items} />;
}

// 「⋯」ボタンとそのメニュー。items: [{ label, onClick, disabled, danger }]
function MenuButton({ items, className = "" }) {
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
        title="操作"
        onClick={toggle}
      >
        ⋯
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

// data-memo-id の入力欄にフォーカスしてカーソルを末尾に置く (再描画後に実行)
function focusEnd(root, id) {
  requestAnimationFrame(() => {
    const el = root?.querySelector(`[data-memo-id="${id}"]`);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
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
