"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Champ, LaneScore, LaneSummary, laneGames, summarize } from "../lol-stat/lol-stat";
import { AutoTextarea, DueBadge, MenuButton, ROLE_LABEL } from "./lol-pick";
import { POOL, championId } from "./pool.mjs";
import { RIOT_IDS, fetchChampions } from "./summoner";
import { useGameStore } from "./games";
import { useReviewMemos } from "./use-review-memos";
import {
  OppLabel,
  REVIEW_POSITION,
  compareGameTime,
  groupByOpp,
  isDue,
  isGeneralNoteOf,
  nextReviewDays,
  postponeReview,
} from "./review-notes";
import "./lol.css";
import "./lol-review.css";

const VIEWS = [
  { id: "add", label: "追加" },
  { id: "review", label: "まとめ" },
];
const GAMES_STEP = 10; // 最初に表示する試合数 =「もっと見る」で増やす数

const QUEUES = {
  SOLORANKED: "ソロ",
  FLEXRANKED: "フレックス",
  NORMAL: "ノーマル",
  ARAM: "ARAM",
};
const POSITIONS = { TOP: "TOP", JUNGLE: "JG", MID: "MID", ADC: "ADC", SUPPORT: "SUP" };

const two = (n) => String(n).padStart(2, "0");
const formatDate = (iso) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
const formatLength = (s) => `${Math.floor(s / 60)}:${two(s % 60)}`;

// "5:30" → { min: "5", sec: "30" }。読めない古いメモは空
function splitTime(t) {
  const m = t.match(/^(\d{1,2})(?:[:：](\d{1,2})?)?$/);
  return { min: m?.[1] ?? "", sec: m?.[2] ?? "" };
}
const joinTime = ({ min, sec }) => (min || sec ? `${min || "0"}:${sec.padStart(2, "0")}` : "");

const ROLES = Object.keys(ROLE_LABEL);

// 自チャンプのロール: pick のプールにあればそのロール。なければメモの試合で多いほうのポジション
// どちらでもわからないもの (ARAM だけのチャンプ・次の試合) は null = 両方のタブに出す
function champRole(champ, champs, all) {
  const id = champs[champ]?.id;
  const pooled = ROLES.find((r) => POOL[r].some((name) => championId(name) === id));
  if (pooled) return pooled;
  const count = (r) =>
    all.filter((m) => m.champ === champ && m.position === REVIEW_POSITION[r]).length;
  const best = ROLES.reduce((a, b) => (count(b) > count(a) ? b : a));
  return count(best) > 0 ? best : null;
}

// まとめで必ず先頭に出す自チャンプ (メモがあるとき)
const FIRST_CHAMP = { mid: "Ahri", jg: "Diana" };

// まとめのまとまり: ロールごとに、メイン (自チャンプを隠したメモ) と自チャンプごとのメモ
// チャンプはメモの総数 (all) が多い順 = アーカイブしても並びが動かない。FIRST_CHAMP だけは先頭
function reviewGroups(memos, all, champs) {
  const totals = new Map();
  for (const m of all) if (!m.hide_champ) totals.set(m.champ, (totals.get(m.champ) ?? 0) + 1);
  const byChamp = [...totals]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([champ]) => ({
      champ,
      role: champRole(champ, champs, all),
      memos: memos.filter((m) => !m.hide_champ && m.champ === champ),
    }))
    .filter((g) => g.memos.length > 0);
  return ROLES.map((role) => {
    const main = memos.filter((m) => isGeneralNoteOf(m, role));
    const isFirst = (g) => champs[g.champ]?.id === championId(FIRST_CHAMP[role]);
    const own = byChamp
      .filter((g) => g.role === role || g.role === null)
      .sort((a, b) => isFirst(b) - isFirst(a));
    return {
      role,
      main,
      byChamp: own,
      count: own.reduce((n, g) => n + g.memos.length, main.length),
    };
  });
}

// ジャンルの候補: これまでのメモ (アーカイブ含む) で使ったもの。よく使う順
function genreOptions(memos) {
  const counts = new Map();
  for (const m of memos ?? []) counts.set(m.genre, (counts.get(m.genre) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([g]) => g);
}

// 次の試合 (OP.GG にまだ出ていない試合) のメモ: game_id は "pending:<書いた時点で一番新しかった試合の id>"
// チャンプは 0 (= ?)。次に更新で新しい試合が入ったら、その試合に付け替える
const PENDING = "pending:";
export const isPending = (m) => m.game_id.startsWith(PENDING);

// 付け替え先: 書いた時点の最新の試合より新しく、書いた時刻より前に始まった試合のうち一番新しいもの
function pendingTarget(m, games) {
  const after = m.game_id.slice(PENDING.length);
  const prev = games.find((g) => g.id === after);
  const created = Date.parse(m.created_at);
  return games.find(
    (g) =>
      g.id !== after &&
      Date.parse(g.at) < created &&
      (!prev || Date.parse(g.at) > Date.parse(prev.at))
  );
}

// 新しい試合から、試合の中では時間順
function compareMemos(a, b) {
  if (a.game_id !== b.game_id) return Date.parse(b.game_at) - Date.parse(a.game_at);
  return compareGameTime(a, b);
}

export function LolReview() {
  const { memos, signedOut, error: memoError, add, update, remove } = useReviewMemos();
  const [champs, setChamps] = useState({});
  const [showArchived, setShowArchived] = useState(false);
  // 振り返りの基準時刻。開いた時点で固定 (「また○日後」で一覧から消える)
  const [now] = useState(() => Date.now());
  // 画面: add (試合を選んでメモを追加) / review (まとめ)
  const [view, setView] = useState("add");
  // まとめ画面: 振り返りの時期が来たメモだけ / すべて
  const [dueOnly, setDueOnly] = useState(true);
  const [openGame, setOpenGame] = useState(null);

  // 試合は pick と共通のデータ (保存済み)。「更新」で OP.GG から新しい試合を取る
  const { games: allGames, loading, syncing, progress, error: gameError, sync } = useGameStore();
  const [shown, setShown] = useState(GAMES_STEP);

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
  }, []);

  const archivedCount = memos?.filter((m) => m.archived).length ?? 0;
  const visible = useMemo(
    () => (memos ?? []).filter((m) => showArchived || !m.archived).sort(compareMemos),
    [memos, showArchived]
  );

  const genres = useMemo(() => genreOptions(memos), [memos]);

  // lol pick の「編集」から来たとき (#review/<メモの id>): そのメモの試合を開いて編集にする
  // (このタブはマウント後にしか描かないので window を読める)
  const [editTarget, setEditTarget] = useState(() => {
    const hit = window.location.hash.match(/^#review\/(.+)$/);
    return hit ? { id: decodeURIComponent(hit[1]), opened: false } : null;
  });
  useEffect(() => {
    if (window.location.hash.startsWith("#review/")) history.replaceState(null, "", "#review");
  }, []);
  // メモと試合が読めたら、その試合を開く (描画中に一度だけ state を合わせる)
  if (editTarget && !editTarget.opened && memos && allGames) {
    const m = memos.find((x) => x.id === editTarget.id);
    const i = m && !isPending(m) ? allGames.findIndex((g) => g.id === m.game_id) : -1;
    if (!m || (!isPending(m) && i < 0)) {
      setEditTarget(null);
    } else {
      setEditTarget({ ...editTarget, opened: true });
      setView("add");
      if (m.archived) setShowArchived(true);
      if (isPending(m)) {
        setOpenGame(PENDING);
      } else {
        // 表示している試合より古ければ、その試合まで出す
        setShown((n) => Math.max(n, Math.ceil((i + 1) / GAMES_STEP) * GAMES_STEP));
        setOpenGame(m.game_id);
      }
    }
  }
  const autoEditProps = (m) =>
    editTarget?.opened && m.id === editTarget.id
      ? { autoEdit: true, onAutoEdit: () => setEditTarget(null) }
      : {};

  // 次の試合のメモを、更新で入った試合に付け替える
  const resolving = useRef(new Set());
  useEffect(() => {
    if (!memos || !allGames) return;
    for (const m of memos) {
      if (!isPending(m) || resolving.current.has(m.id)) continue;
      const g = pendingTarget(m, allGames);
      if (!g) continue;
      resolving.current.add(m.id);
      update(m.id, {
        game_id: g.id,
        game_at: g.at,
        champ: g.champ,
        // 次の試合のメモで対面を選んでいたらそのまま
        opp: m.opp ?? g.opp,
        position: g.position,
        win: g.win,
      }).finally(() => resolving.current.delete(m.id));
    }
  }, [memos, allGames, update]);
  const pendingMemos = visible.filter(isPending);
  const pendingOpen = openGame === PENDING;
  const due = (memos ?? []).filter((m) => isDue(m, now));

  const gamesById = useMemo(() => new Map((allGames ?? []).map((g) => [g.id, g])), [allGames]);
  const itemProps = { genres, champs, gamesById, update, remove, now };
  const games = (allGames ?? []).slice(0, shown);
  const hasMore = (allGames?.length ?? 0) > shown;
  const archivedToggle = (
    <button
      className={showArchived ? "toggle-on" : ""}
      aria-pressed={showArchived}
      onClick={() => setShowArchived((v) => !v)}
    >
      アーカイブも表示 ({archivedCount})
    </button>
  );

  return (
    <main className="stat-main">
      <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL レビュー</h1>
      <p className="label" style={{ margin: "0 0 12px" }}>
        {RIOT_IDS.join(" + ")} · OP.GG の全試合
        {syncing && ` · 取得中… ${progress}試合`}
      </p>
      <nav className="lol-tabs review-tabs" role="tablist">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            className={view === v.id ? "active" : undefined}
            onClick={() => setView(v.id)}
          >
            {v.label}
            {v.id === "review" && <DueBadge count={due.length} />}
          </button>
        ))}
      </nav>
      {memoError && <p className="review-error">メモのエラー: {memoError}</p>}

      {view === "review" ? (
        <>
          <div className="stat-toolbar review-toolbar">
            <button
              className={dueOnly ? "toggle-on" : ""}
              aria-pressed={dueOnly}
              onClick={() => setDueOnly(true)}
            >
              振り返りのみ ({due.length})
            </button>
            <button
              className={dueOnly ? "" : "toggle-on"}
              aria-pressed={!dueOnly}
              onClick={() => setDueOnly(false)}
            >
              すべて表示 ({visible.length})
            </button>
            {!dueOnly && archivedToggle}
          </div>
          <ReviewList
            shown={dueOnly ? due : visible}
            dueOnly={dueOnly}
            memos={memos}
            games={allGames}
            signedOut={signedOut}
            memoError={memoError}
            {...itemProps}
          />
        </>
      ) : (
        <>
          <div className="stat-toolbar">
            <button onClick={() => sync()} disabled={loading || syncing}>
              更新
            </button>
            <button onClick={() => sync({ all: true })} disabled={loading || syncing}>
              全部更新
            </button>
            {archivedToggle}
          </div>
          <section>
            <h2>試合</h2>
            <ol className="review-games">
              <li>
                <button
                  className="review-game"
                  aria-expanded={pendingOpen}
                  onClick={() => setOpenGame(pendingOpen ? null : PENDING)}
                >
                  <span className="sub">次</span>
                  <Matchup champs={champs} champ={0} opp={0} />
                  <span className="sub review-game-info">OP.GG にまだない試合 (更新で付け替え)</span>
                  <span className="review-count">
                    {pendingMemos.length > 0 && `メモ ${pendingMemos.length} `}
                    {pendingOpen ? "▴" : "＋"}
                  </span>
                </button>
                {pendingOpen && (
                  <div className="review-game-body">
                    {pendingMemos.length > 0 && (
                      <ul className="review-memos">
                        {pendingMemos.map((m) => (
                          <MemoItem key={m.id} m={m} {...itemProps} {...autoEditProps(m)} />
                        ))}
                      </ul>
                    )}
                    {memos ? (
                      <MemoForm
                        genres={genres}
                        champs={champs}
                        champ={0}
                        opp={0}
                        submitLabel="追加"
                        onSubmit={(input) =>
                          add({
                            game_id: PENDING + (allGames?.[0]?.id ?? ""),
                            game_at: new Date().toISOString(),
                            champ: 0,
                            opp: null,
                            position: null,
                            win: false,
                            ...input,
                          })
                        }
                      />
                    ) : (
                      signedOut && <p className="label">メモを使うにはログインしてください</p>
                    )}
                  </div>
                )}
              </li>
              {games.map((g) => {
                const open = openGame === g.id;
                const own = visible.filter((m) => m.game_id === g.id);
                return (
                  <li key={g.id}>
                    <button
                      className="review-game"
                      aria-expanded={open}
                      onClick={() => setOpenGame(open ? null : g.id)}
                    >
                      <span className={g.win ? "res-win" : "res-lose"}>{g.win ? "勝" : "負"}</span>
                      <Matchup champs={champs} champ={g.champ} opp={g.opp} />
                      {/* JUNGLE はレーンがないので出さない */}
                      {g.position !== "JUNGLE" && <LaneScore lane={g.lane} />}
                      <span className="sub review-game-info">
                        {[
                          POSITIONS[g.position],
                          g.kda,
                          QUEUES[g.type] ?? g.type,
                          formatLength(g.length),
                          formatDate(g.at),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="review-count">
                        {own.length > 0 && `メモ ${own.length} `}
                        {open ? "▴" : "＋"}
                      </span>
                    </button>
                    {open && (
                      <div className="review-game-body">
                        {own.length > 0 && (
                          <ul className="review-memos">
                            {own.map((m) => (
                              <MemoItem key={m.id} m={m} {...itemProps} {...autoEditProps(m)} />
                            ))}
                          </ul>
                        )}
                        {memos ? (
                          <MemoForm
                            genres={genres}
                            champs={champs}
                            champ={g.champ}
                            opp={g.opp}
                            enemies={g.enemies}
                            submitLabel="追加"
                            onSubmit={(input) =>
                              add({
                                game_id: g.id,
                                game_at: g.at,
                                champ: g.champ,
                                opp: g.opp,
                                position: g.position,
                                win: g.win,
                                ...input,
                              })
                            }
                          />
                        ) : (
                          signedOut && <p className="label">メモを使うにはログインしてください</p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {gameError && <p className="review-error">戦績のエラー: {gameError}</p>}
            {loading ? (
              <p className="label">読み込み中…</p>
            ) : (
              hasMore && (
                <button onClick={() => setShown((n) => n + GAMES_STEP)}>もっと見る</button>
              )
            )}
          </section>
        </>
      )}
    </main>
  );
}

// 折りたためるセクション。閉じても中身は残す (編集中のメモを消さない)
// info: 見出しの名前の横に出すもの
function Fold({
  as: Heading,
  headingClass,
  className,
  title,
  count,
  due = 0,
  info,
  open,
  onToggle,
  children,
}) {
  return (
    <section className={className}>
      <Heading className={headingClass}>
        <button className="review-fold" aria-expanded={open} onClick={onToggle}>
          <span className="history-caret">{open ? "▾" : "▸"}</span>
          {title}
          {info}
          <DueBadge count={due} />
          <span className="label">({count})</span>
        </button>
      </Heading>
      <div hidden={!open}>{children}</div>
    </section>
  );
}

// まとめの一覧: MID / JUNGLE のタブの中に、メイン → 自チャンプごと。それぞれの中は対面ごと
function ReviewList({ shown, dueOnly, memos, games, signedOut, memoError, ...itemProps }) {
  const { champs, now } = itemProps;
  const dueCount = (list) => list.filter((m) => isDue(m, now)).length;
  const [role, setRole] = useState(ROLES[0]);
  // 閉じているセクションのキー: "main:<ロール>" / "champ:<id>" / "<親>/<対面の id>"
  const [closed, setClosed] = useState(() => new Set());
  const groups = reviewGroups(shown, memos ?? [], champs);
  // 自チャンプのレーン戦績 (pick と同じくランクの全期間)。JUNGLE はレーンがないので出さない
  const laneByRole = useMemo(
    () =>
      Object.fromEntries(
        ROLES.filter((r) => r !== "jg").map((r) => [r, laneGames(games, REVIEW_POSITION[r])])
      ),
    [games]
  );
  const laneOf = (r, champ) =>
    summarize((laneByRole[r] ?? []).filter((game) => game.champ === champ));
  const mainKey = (g) => `main:${g.role}`;
  const champKey = (g) => `champ:${g.champ}`;

  const foldProps = (key) => ({
    open: !closed.has(key),
    onToggle: () =>
      setClosed((prev) => {
        const next = new Set(prev);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  });
  const oppSections = (parent, list) =>
    groupByOpp(list).map((o) => {
      const key = `${parent}/${o.opp ?? "general"}`;
      return (
        <Fold
          key={key}
          as="h3"
          className="review-notes-group"
          headingClass="review-notes-title"
          title={<OppLabel opp={o.opp} champs={champs} />}
          count={o.memos.length}
          {...foldProps(key)}
        >
          <ul className="review-memos">
            {o.memos.map((m) => (
              <MemoItem key={m.id} m={m} grouped {...itemProps} />
            ))}
          </ul>
        </Fold>
      );
    });

  return (
    <div>
      <p className="label" style={{ margin: "0 0 8px" }}>
        書いて3日たったメモ。把握できていればアーカイブ、まだなら3日後、そのあとは7日ごとにもう一度
      </p>
      {shown.length > 0 ? (
        <>
          <nav className="lol-tabs memo-tabs" role="tablist">
            {groups.map((g) => (
              <button
                key={g.role}
                role="tab"
                aria-selected={role === g.role}
                className={role === g.role ? "active" : undefined}
                onClick={() => setRole(g.role)}
              >
                {ROLE_LABEL[g.role]} ({g.count})
              </button>
            ))}
          </nav>
          <div className="stat-toolbar">
            <button className="link-button" onClick={() => setClosed(new Set())}>
              すべて開く
            </button>
            <button
              className="link-button"
              // 一番上のセクションだけ閉じる (1つ開けばその中のメモがすぐ見える)
              onClick={() =>
                setClosed(new Set(groups.flatMap((g) => [mainKey(g), ...g.byChamp.map(champKey)])))
              }
            >
              すべて閉じる
            </button>
          </div>
          {groups.map((g) => (
            <div key={g.role} role="tabpanel" hidden={role !== g.role}>
              {g.count === 0 && <p className="label">メモはありません</p>}
              {g.main.length > 0 && (
                <Fold
                  as="h2"
                  headingClass="section-title"
                  title="メイン"
                  count={g.main.length}
                  due={dueCount(g.main)}
                  {...foldProps(mainKey(g))}
                >
                  {oppSections(mainKey(g), g.main)}
                </Fold>
              )}
              {g.byChamp.map((c) => (
                <Fold
                  key={c.champ}
                  as="h2"
                  headingClass="section-title"
                  title={c.champ ? <Champ champ={champs[c.champ]} /> : "次の試合"}
                  count={c.memos.length}
                  due={dueCount(c.memos)}
                  info={<LaneSummary s={laneOf(g.role, c.champ)} />}
                  {...foldProps(champKey(c))}
                >
                  {oppSections(champKey(c), c.memos)}
                </Fold>
              ))}
            </div>
          ))}
        </>
      ) : (
        <p className="label">
          {signedOut
            ? "メモを使うにはログインしてください"
            : memos
              ? dueOnly
                ? "今振り返るメモはありません"
                : "メモはありません"
              : memoError
                ? "メモを読み込めませんでした"
                : "読み込み中…"}
        </p>
      )}
    </div>
  );
}

// 隠したチャンプは透明にして残す。onToggle* があればチャンプを押して隠す・戻す
function Matchup({
  champs,
  champ,
  opp,
  hideChamp = false,
  hideOpp = false,
  onToggleChamp,
  onToggleOpp,
  onPickOpp,
}) {
  return (
    <span className="review-matchup">
      <MatchupChamp champ={champs[champ]} hidden={hideChamp} onToggle={onToggleChamp} />
      {opp != null && (
        <>
          <span className="sub">vs</span>
          <MatchupChamp
            champ={champs[opp]}
            hidden={hideOpp}
            onToggle={onToggleOpp}
            onPick={onPickOpp}
          />
        </>
      )}
    </span>
  );
}

const LONG_PRESS = 1000; // 長押しで対面を選び直すまでの時間 (離さなくても出る)

// onPick があれば1秒長押しでチャンプを選び直す (そのときは隠す・戻すはしない)
function MatchupChamp({ champ, hidden, onToggle, onPick }) {
  const timer = useRef(null);
  const pressed = useRef(false); // 長押しで選び直しを出した → 続く click は無視
  const cancel = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  const className = hidden ? "review-faded" : undefined;
  if (!onToggle) {
    return (
      <span className={className}>
        <Champ champ={champ} />
      </span>
    );
  }
  const press = onPick && {
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      pressed.current = false;
      cancel();
      const el = e.currentTarget;
      timer.current = setTimeout(() => {
        timer.current = null;
        pressed.current = true;
        onPick(el);
      }, LONG_PRESS);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    // スマホの長押しメニューを出さない
    onContextMenu: (e) => e.preventDefault(),
  };
  return (
    <button
      type="button"
      className={["review-champ-toggle", onPick && "review-long-press", className]
        .filter(Boolean)
        .join(" ")}
      aria-pressed={hidden}
      title={
        (hidden ? "隠している (このチャンプに関わらないメモ)。押すと戻す" : "押すと隠す") +
        (onPick ? "。長押しで変更" : "")
      }
      onClick={() => {
        if (pressed.current) pressed.current = false;
        else onToggle();
      }}
      {...press}
    >
      <Champ champ={champ} />
    </button>
  );
}

// 次の試合のメモで対面を選んでいなければ ? を出す
const memoOpp = (m) => m.opp ?? (isPending(m) ? 0 : null);

// 試合の中のメモ用: 隠したことだけを短く示す
function scopeLabel(m) {
  const champ = !m.hide_champ;
  const opp = m.opp != null && !m.hide_opp;
  if (!champ && !opp) return "全般";
  if (!champ) return "対面のみ";
  if (m.opp != null && !opp) return "自チャンプのみ";
  return null;
}

// grouped: まとめの一覧の中 (対戦は見出しにあるので、試合の日時だけ出す)
function MemoItem({
  m,
  genres,
  champs,
  gamesById,
  update,
  remove,
  grouped,
  now,
  autoEdit,
  onAutoEdit,
}) {
  // autoEdit: lol pick の「編集」から来たメモ。編集で開いてそこまでスクロール
  const [editing, setEditing] = useState(!!autoEdit);
  const ref = useRef(null);
  useEffect(() => {
    if (!autoEdit) return;
    ref.current?.scrollIntoView({ block: "center" });
    onAutoEdit();
  }, [autoEdit, onAutoEdit]);
  const due = isDue(m, now);
  return (
    <li
      ref={ref}
      className={[
        m.important && "important",
        m.archived && "archived",
        due && "due",
        editing && "editing",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="review-body">
        {/* 編集中はフォームが見出しごと編集にする */}
        {!editing && (
          <div className="review-meta">
            {!grouped && scopeLabel(m) && (
              <span className="review-general">{scopeLabel(m)}</span>
            )}
            {m.game_time && <b className="review-time">{m.game_time}</b>}
            <span className="review-genre">{m.genre}</span>
            {grouped && (
              <span className="sub">
                {formatDate(m.game_at)}
                {isPending(m) && " 次の試合"}
              </span>
            )}
            {due && (
              <span className="review-due" role="group" aria-label="振り返り">
                <span className="review-due-mark">振り返り</span>
                <button onClick={() => update(m.id, { archived: true })}>把握した</button>
                <button onClick={() => update(m.id, postponeReview(m))}>
                  また{nextReviewDays(m)}日後
                </button>
              </span>
            )}
          </div>
        )}
        {editing ? (
          <MemoForm
            initial={m}
            genres={genres}
            champs={champs}
            opp={memoOpp(m)}
            enemies={gamesById.get(m.game_id)?.enemies}
            submitLabel="保存"
            onSubmit={async (input) => {
              const ok = await update(m.id, input);
              if (ok) setEditing(false);
              return ok;
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className="review-detail">{m.detail}</div>
        )}
      </div>
      {/* 編集中はフォームの保存・キャンセルだけにする */}
      {!editing && (
        <MenuButton
          items={[
            { label: "編集", onClick: () => setEditing(true) },
            {
              label: m.important ? "重要を外す" : "重要にする",
              onClick: () => update(m.id, { important: !m.important }),
            },
            {
              label: m.archived ? "アーカイブを解除" : "アーカイブする",
              onClick: () => update(m.id, { archived: !m.archived }),
            },
            {
              label: "削除",
              danger: true,
              onClick: () => window.confirm("このメモを削除しますか？") && remove(m.id),
            },
          ]}
        />
      )}
    </li>
  );
}

// 日本語入力の変換中はそのまま見せて (onRaw)、確定したときに整える (onCommit)
function DigitInput({ label, onRaw, onCommit, ...props }) {
  return (
    <input
      inputMode="numeric"
      placeholder={label}
      aria-label={label}
      onChange={(e) => (e.nativeEvent.isComposing ? onRaw : onCommit)(e.target.value)}
      onCompositionEnd={(e) => onCommit(e.currentTarget.value, true)}
      {...props}
    />
  );
}

// 分と秒の入力。":" は固定表示で、":" を打つと秒へ移る
function TimeInput({ value, onChange }) {
  const minRef = useRef(null);
  const secRef = useRef(null);

  const changeMin = (raw, grew = raw.length > value.min.length) => {
    const t = raw.normalize("NFKC").replace(/[^\d:]/g, "");
    const [, min, colon, rest] = t.match(/^(\d{0,2})(:?)\D*(\d{0,2})/);
    // "530" や "5:30" とまとめて入ったら、残りは秒に入れる
    const sec = rest && (colon || !value.sec) ? rest : value.sec;
    onChange({ min, sec });
    // 2桁では移らない (自分で Tab を押すので)。":" を打ったときだけ秒へ
    if (grew && colon) {
      secRef.current.focus();
      secRef.current.select();
    }
  };
  const changeSec = (raw) =>
    onChange({ ...value, sec: raw.normalize("NFKC").replace(/\D/g, "").slice(0, 2) });

  return (
    <span className="review-time-input" role="group" aria-label="試合内の時間">
      <DigitInput
        ref={minRef}
        label="分"
        value={value.min}
        onRaw={(min) => onChange({ ...value, min })}
        onCommit={changeMin}
      />
      :
      <DigitInput
        ref={secRef}
        label="秒"
        value={value.sec}
        onRaw={(sec) => onChange({ ...value, sec })}
        onCommit={changeSec}
        onKeyDown={(e) => {
          // 秒が空で Backspace → 分に戻る
          if (e.key === "Backspace" && !value.sec && !e.nativeEvent.isComposing) {
            e.preventDefault();
            minRef.current.focus();
          }
        }}
      />
    </span>
  );
}

// 追加・編集の共通フォーム。onSubmit は保存できたら true を返す
function MemoForm({
  initial,
  genres,
  champs,
  champ = initial?.champ,
  opp = initial?.opp ?? null,
  enemies,
  submitLabel,
  onSubmit,
  onCancel,
}) {
  const initialTime = splitTime(initial?.game_time ?? "");
  const [time, setTime] = useState(initialTime);
  const [genre, setGenre] = useState(initial?.genre ?? "");
  const [detail, setDetail] = useState(initial?.detail ?? "");
  const [hideChamp, setHideChamp] = useState(initial?.hide_champ ?? false);
  const [hideOpp, setHideOpp] = useState(initial?.hide_opp ?? false);
  // 対面: 既定は試合の対面 (同じレーン)。選び直せる
  const [oppId, setOppId] = useState(opp);
  // 対面の選び直しのポップアップ: 見出しの行の中での対面ボタンの左端 (px)。null は閉じている
  const [picking, setPicking] = useState(null);
  const metaRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const incomplete = !genre.trim() || !detail.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (saving || incomplete) return;
    setSaving(true);
    // 時間に触っていなければ元の文字列のまま (読めない形式の古いメモを消さない)
    const touched = time.min !== initialTime.min || time.sec !== initialTime.sec;
    const game_time = initial && !touched ? initial.game_time : joinTime(time);
    const ok = await onSubmit({
      game_time,
      genre: genre.trim(),
      detail: detail.trim(),
      hide_champ: hideChamp,
      hide_opp: hideOpp,
      opp: oppId || null, // 0 (= 次の試合で未選択の ?) は null
    });
    setSaving(false);
    // 追加は続けて書けるようにジャンルだけ残す (編集はフォームごと閉じる)
    if (ok && !initial) {
      setTime(splitTime(""));
      setDetail("");
      setHideChamp(false);
      setHideOpp(false);
      setOppId(opp);
      setPicking(null);
    }
  };

  return (
    <form className="review-form" onSubmit={submit}>
      {/* 見出し (対戦と時間) をそのまま入力にする。チャンプを押すと隠す
          = そのチャンプに関わらない一般的なメモ。対面は長押しで選び直す */}
      <div className="review-meta review-edit-meta" ref={metaRef}>
        <Matchup
          champs={champs}
          champ={champ}
          // 対面のない試合 (ARAM など) でも相手5人がわかれば ? から選べるようにする
          opp={oppId ?? (enemies?.length ? 0 : null)}
          hideChamp={hideChamp}
          hideOpp={hideOpp}
          onToggleChamp={() => setHideChamp((v) => !v)}
          onToggleOpp={() => setHideOpp((v) => !v)}
          onPickOpp={(el) =>
            setPicking(
              el.getBoundingClientRect().left - metaRef.current.getBoundingClientRect().left
            )
          }
        />
        <TimeInput value={time} onChange={setTime} />
        {picking != null && (
          <OppPopup left={picking} onClose={() => setPicking(null)}>
            <OppPicker
              champs={champs}
              enemies={enemies}
              value={oppId}
              onChange={(id) => {
                setOppId(id);
                setPicking(null);
              }}
              onClose={() => setPicking(null)}
            />
          </OppPopup>
        )}
      </div>
      <input
        className="genre"
        value={genre}
        onChange={(e) => setGenre(e.target.value)}
        placeholder="ジャンル (例: レーン戦)"
        aria-label="ジャンル"
      />
      {genres.length > 0 && (
        <div className="review-genre-options" role="group" aria-label="ジャンルの候補">
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              className={g === genre.trim() ? "on" : ""}
              onClick={() => setGenre(g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}
      <AutoTextarea
        className="detail"
        rows={2}
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        onKeyDown={(e) => {
          // Enter で保存、Shift+Enter で改行
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
        }}
        placeholder="詳細"
        aria-label="詳細"
      />
      <button className="primary" disabled={saving || incomplete}>
        {submitLabel}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          キャンセル
        </button>
      )}
    </form>
  );
}

// 対面の選び直しのポップアップ: 見出しの行のすぐ下、対面ボタンの位置に出す。外を押す・Esc で閉じる
function OppPopup({ left, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const onPointerDown = (e) => {
      if (!ref.current?.contains(e.target)) onClose();
    };
    const onKeyDown = (e) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);
  return (
    <div className="review-opp-popup" ref={ref} style={{ left }}>
      {children}
    </div>
  );
}

// 対面を選ぶ (ポップアップの中身): 試合の相手5人があればその中から、ない (古い試合・次の試合) なら全チャンピオンから
function OppPicker({ champs, enemies, value, onChange, onClose }) {
  const close = (
    <button type="button" className="review-opp-close" title="閉じる" onClick={onClose}>
      ×
    </button>
  );
  if (enemies?.length) {
    return (
      <div
        className="review-opp-picker"
        role="group"
        aria-label="対面"
      >
        <span className="sub">対面</span>
        {enemies.map((id) => (
          <button
            key={id}
            type="button"
            className={id === value ? "on" : undefined}
            aria-pressed={id === value}
            title={champs[id]?.name}
            onClick={() => onChange(id)}
          >
            {champs[id] ? (
              <img src={champs[id].img} alt={champs[id].name} width={24} height={24} />
            ) : (
              "?"
            )}
          </button>
        ))}
        {close}
      </div>
    );
  }
  return (
    <OppSearch champs={champs} value={value} onChange={onChange}>
      {close}
    </OppSearch>
  );
}

const normalizeName = (s) => s.toLowerCase().replace(/[\s'.&]/g, "");

function OppSearch({ champs, value, onChange, children }) {
  const listId = useId();
  const [text, setText] = useState("");
  const options = useMemo(
    () =>
      Object.entries(champs)
        .map(([id, c]) => ({ id: Number(id), name: c.name, key: normalizeName(c.name) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [champs]
  );
  // 名前が一致するか、前方一致が1つだけならそのチャンピオン
  const change = (t) => {
    setText(t);
    const n = normalizeName(t);
    if (!n) return;
    const exact = options.find((o) => o.key === n);
    const hits = options.filter((o) => o.key.startsWith(n));
    const hit = exact ?? (hits.length === 1 ? hits[0] : null);
    if (hit && hit.id !== value) onChange(hit.id);
  };
  return (
    <div className="review-opp-picker">
      <span className="sub">対面</span>
      <input
        list={listId}
        autoFocus
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          // Enter でフォームを送らない。Esc で閉じる
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="チャンピオン名で選ぶ"
        aria-label="対面のチャンピオン"
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o.id} value={o.name} />
        ))}
      </datalist>
      {children}
    </div>
  );
}
