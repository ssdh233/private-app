"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Champ } from "../lol-stat/lol-stat";
import { AutoTextarea } from "./lol-pick";
import { RIOT_ID, fetchChampions, fetchGamePage, fetchPuuid } from "./summoner";
import { useReviewMemos } from "./use-review-memos";
import "./lol.css";
import "./lol-review.css";

const GAMES_STEP = 10; // 最初に表示する試合数 =「もっと見る」で増やす数

const QUEUES = {
  SOLORANKED: "ソロ",
  FLEXRANKED: "フレックス",
  NORMAL: "ノーマル",
  ARAM: "ARAM",
};
const POSITIONS = { TOP: "TOP", JUNGLE: "JG", MID: "MID", ADC: "ADC", SUPPORT: "SUP" };

// 1試合を表示に必要な項目だけにする。リメイクは null
function toGame(game, puuid) {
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
    kda: `${me.stats.kill}/${me.stats.death}/${me.stats.assist}`,
    win: me.stats.result === "WIN",
  };
}

const two = (n) => String(n).padStart(2, "0");
const formatDate = (iso) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
const formatLength = (s) => `${Math.floor(s / 60)}:${two(s % 60)}`;

// "5:30" / "5" (分) → 秒。時間なし・読めないものは試合の最後に並べる
function gameSeconds(t) {
  const m = t.match(/^(\d+)(?:[:：](\d+))?/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : Infinity;
}
// "5:30" → { min: "5", sec: "30" }。読めない古いメモは空
function splitTime(t) {
  const m = t.match(/^(\d{1,2})(?:[:：](\d{1,2})?)?$/);
  return { min: m?.[1] ?? "", sec: m?.[2] ?? "" };
}
const joinTime = ({ min, sec }) => (min || sec ? `${min || "0"}:${sec.padStart(2, "0")}` : "");
// 新しい試合から、試合の中では時間順
const REVIEW_INTERVAL = 3 * 24 * 60 * 60 * 1000;

// 振り返りの時期が来ているか (アーカイブしたものはもう振り返らない)
const isDue = (m, now) => !m.archived && m.review_at != null && Date.parse(m.review_at) <= now;

function compareMemos(a, b) {
  if (a.game_id !== b.game_id) return Date.parse(b.game_at) - Date.parse(a.game_at);
  const x = gameSeconds(a.game_time);
  const y = gameSeconds(b.game_time);
  return x === y ? Date.parse(a.created_at) - Date.parse(b.created_at) : x - y;
}

export function LolReview() {
  const { memos, signedOut, error: memoError, add, update, remove } = useReviewMemos();
  const [champs, setChamps] = useState({});
  const [showArchived, setShowArchived] = useState(false);
  // 振り返りの基準時刻。開いた時点で固定 (「また3日後」で一覧から消える)
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState({ champ: "", opp: "", genre: "" });
  const [openGame, setOpenGame] = useState(null);

  // cursor: 次のページの起点 (取得済みの一番古い試合)
  const [history, setHistory] = useState({ puuid: null, games: [], cursor: null, done: false });
  const [shown, setShown] = useState(GAMES_STEP);
  const [loading, setLoading] = useState(true);
  const [gameError, setGameError] = useState("");

  // prev なしなら最新から、ありならその続きを取る
  const load = async (prev) => {
    try {
      const puuid = prev?.puuid ?? (await fetchPuuid());
      const list = await fetchGamePage(puuid, prev?.cursor);
      setHistory({
        puuid,
        games: [...(prev?.games ?? []), ...list.map((g) => toGame(g, puuid)).filter(Boolean)],
        cursor: list.at(-1)?.created_at ?? null,
        done: !list.length,
      });
      setGameError("");
    } catch (e) {
      setGameError(e.message);
    }
    setLoading(false);
  };
  const reload = (prev) => {
    setLoading(true);
    load(prev);
  };
  const refresh = () => {
    setShown(GAMES_STEP);
    reload();
  };
  // 取得済みの分で足りなければ次のページも取る
  const showMore = () => {
    const next = Math.min(shown, history.games.length) + GAMES_STEP;
    setShown(next);
    if (history.games.length < next && !history.done) reload(history);
  };

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
    // load は await の後でしか state を変えない
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  const archivedCount = memos?.filter((m) => m.archived).length ?? 0;
  const visible = useMemo(
    () => (memos ?? []).filter((m) => showArchived || !m.archived).sort(compareMemos),
    [memos, showArchived]
  );

  // ジャンルの候補: これまでのメモ (アーカイブ含む) で使ったもの。よく使う順
  const genres = useMemo(() => {
    const counts = new Map();
    for (const m of memos ?? []) counts.set(m.genre, (counts.get(m.genre) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [memos]);

  // 絞り込み (メモ一覧だけに効く)。選択肢は表示中のメモにあるものだけ
  const championName = (id) => champs[id]?.name ?? String(id);
  const byName = (a, b) => championName(a).localeCompare(championName(b));
  const valuesOf = (key) => [
    ...new Set(
      visible
        .filter((m) => !isHidden(m, key))
        .map((m) => m[key])
        .filter((v) => v != null)
    ),
  ];
  const filters = [
    { key: "champ", label: "チャンプ", values: valuesOf("champ").sort(byName), name: championName },
    { key: "opp", label: "対面", values: valuesOf("opp").sort(byName), name: championName },
    {
      key: "genre",
      label: "ジャンル",
      values: valuesOf("genre").sort((a, b) => genres.indexOf(a) - genres.indexOf(b)),
      name: (v) => v,
    },
    // 選んだ値のメモがなくなったら「すべて」に戻す
  ].map((f) => ({ ...f, value: f.values.find((v) => String(v) === filter[f.key]) ?? null }));
  const listed = visible.filter((m) =>
    // 隠したチャンプはそのチャンプに関わらないメモなので、どのチャンプで絞っても出す
    filters.every((f) => f.value === null || isHidden(m, f.key) || m[f.key] === f.value)
  );

  // 振り返り: 書いて3日たったメモ (アーカイブするまで3日ごと)。古い順
  const due = (memos ?? [])
    .filter((m) => isDue(m, now))
    .sort((a, b) => Date.parse(a.review_at) - Date.parse(b.review_at));

  const itemProps = { genres, champs, update, remove, now };
  const games = history.games.slice(0, shown);
  const hasMore = games.length > 0 && (history.games.length > shown || !history.done);

  return (
    <main className="stat-main">
      <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL レビュー</h1>
      <p className="label" style={{ margin: "0 0 12px" }}>
        {RIOT_ID} · OP.GG の全試合
      </p>
      <div className="stat-toolbar">
        <button onClick={refresh} disabled={loading}>
          更新
        </button>
        <button
          className={showArchived ? "toggle-on" : ""}
          aria-pressed={showArchived}
          onClick={() => setShowArchived((v) => !v)}
        >
          アーカイブも表示 ({archivedCount})
        </button>
      </div>
      {memoError && <p className="review-error">メモのエラー: {memoError}</p>}

      {due.length > 0 && (
        <section>
          <h2>振り返り ({due.length})</h2>
          <p className="label" style={{ margin: "0 0 8px" }}>
            把握できていればアーカイブ、まだなら3日後にもう一度
          </p>
          <ul className="review-memos">
            {due.map((m) => (
              <MemoItem key={m.id} m={m} showGame {...itemProps} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>メモ</h2>
        {visible.length > 0 && (
          <div className="review-filters">
            {filters.map((f) => (
              <select
                key={f.key}
                className={f.value === null ? undefined : "on"}
                value={f.value ?? ""}
                onChange={(e) => setFilter((prev) => ({ ...prev, [f.key]: e.target.value }))}
                aria-label={`${f.label}で絞り込む`}
              >
                <option value="">{f.label}: すべて</option>
                {f.values.map((v) => (
                  <option key={v} value={v}>
                    {f.name(v)}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}
        {listed.length > 0 ? (
          <ul className="review-memos">
            {listed.map((m) => (
              <MemoItem key={m.id} m={m} showGame {...itemProps} />
            ))}
          </ul>
        ) : (
          <p className="label">
            {signedOut
              ? "メモを使うにはログインしてください"
              : visible.length > 0
                ? "条件に合うメモはありません"
                : memos
                  ? "表示するメモはありません。下の試合を選んで追加できます"
                  : memoError
                    ? "メモを読み込めませんでした"
                    : "読み込み中…"}
          </p>
        )}
      </section>

      <section>
        <h2>試合</h2>
        <ol className="review-games">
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
                  <span className="sub">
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
                          <MemoItem key={m.id} m={m} {...itemProps} />
                        ))}
                      </ul>
                    )}
                    {memos ? (
                      <MemoForm
                        genres={genres}
                        champs={champs}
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
          hasMore && <button onClick={showMore}>もっと見る</button>
        )}
      </section>
    </main>
  );
}

// メモでそのチャンプ (champ / opp) を隠しているか
const isHidden = (m, key) => (key === "champ" && m.hide_champ) || (key === "opp" && m.hide_opp);

// 隠したチャンプは透明にして残す。onToggle* があればチャンプを押して隠す・戻す
function Matchup({
  champs,
  champ,
  opp,
  hideChamp = false,
  hideOpp = false,
  onToggleChamp,
  onToggleOpp,
}) {
  return (
    <span className="review-matchup">
      <MatchupChamp champ={champs[champ]} hidden={hideChamp} onToggle={onToggleChamp} />
      {opp != null && (
        <>
          <span className="sub">vs</span>
          <MatchupChamp champ={champs[opp]} hidden={hideOpp} onToggle={onToggleOpp} />
        </>
      )}
    </span>
  );
}

function MatchupChamp({ champ, hidden, onToggle }) {
  const className = hidden ? "review-faded" : undefined;
  if (!onToggle) {
    return (
      <span className={className}>
        <Champ champ={champ} />
      </span>
    );
  }
  return (
    <button
      type="button"
      className={["review-champ-toggle", className].filter(Boolean).join(" ")}
      aria-pressed={hidden}
      title={hidden ? "隠している (このチャンプに関わらないメモ)。押すと戻す" : "押すと隠す"}
      onClick={onToggle}
    >
      <Champ champ={champ} />
    </button>
  );
}

// 試合の中のメモ用: 隠したことだけを短く示す
function scopeLabel(m) {
  const champ = !m.hide_champ;
  const opp = m.opp != null && !m.hide_opp;
  if (!champ && !opp) return "全般";
  if (!champ) return "対面のみ";
  if (m.opp != null && !opp) return "自チャンプのみ";
  return null;
}

function MemoItem({ m, genres, champs, update, remove, showGame, now }) {
  const [editing, setEditing] = useState(false);
  const due = isDue(m, now);
  return (
    <li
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
            {showGame ? (
              <Matchup
                champs={champs}
                champ={m.champ}
                opp={m.opp}
                hideChamp={m.hide_champ}
                hideOpp={m.hide_opp}
              />
            ) : (
              scopeLabel(m) && <span className="review-general">{scopeLabel(m)}</span>
            )}
            {m.game_time && <b className="review-time">{m.game_time}</b>}
            <span className="review-genre">{m.genre}</span>
            {showGame && (
              <span className="sub">
                {formatDate(m.game_at)}{" "}
                <span className={m.win ? "res-win" : "res-lose"}>{m.win ? "勝" : "負"}</span>
              </span>
            )}
            {due && (
              <span className="review-due" role="group" aria-label="振り返り">
                <span className="review-due-mark">振り返り</span>
                <button onClick={() => update(m.id, { archived: true })}>把握した</button>
                <button
                  onClick={() =>
                    update(m.id, { review_at: new Date(Date.now() + REVIEW_INTERVAL).toISOString() })
                  }
                >
                  また3日後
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
      <div className="review-actions">
        <button
          className={editing ? "on" : ""}
          aria-pressed={editing}
          onClick={() => setEditing((v) => !v)}
        >
          編集
        </button>
        <button
          className={m.important ? "on" : ""}
          aria-pressed={m.important}
          onClick={() => update(m.id, { important: !m.important })}
        >
          重要
        </button>
        <button
          className={m.archived ? "on" : ""}
          aria-pressed={m.archived}
          onClick={() => update(m.id, { archived: !m.archived })}
        >
          アーカイブ
        </button>
        <button onClick={() => window.confirm("このメモを削除しますか？") && remove(m.id)}>
          削除
        </button>
      </div>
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
function MemoForm({ initial, genres, champs, submitLabel, onSubmit, onCancel }) {
  const initialTime = splitTime(initial?.game_time ?? "");
  const [time, setTime] = useState(initialTime);
  const [genre, setGenre] = useState(initial?.genre ?? "");
  const [detail, setDetail] = useState(initial?.detail ?? "");
  const [hideChamp, setHideChamp] = useState(initial?.hide_champ ?? false);
  const [hideOpp, setHideOpp] = useState(initial?.hide_opp ?? false);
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
    });
    setSaving(false);
    // 追加は続けて書けるようにジャンルだけ残す (編集はフォームごと閉じる)
    if (ok && !initial) {
      setTime(splitTime(""));
      setDetail("");
    }
  };

  return (
    <form className="review-form" onSubmit={submit}>
      {initial ? (
        // 編集: メモの見出し (対戦と時間) をそのまま編集にする。チャンプを押すと隠す
        // = そのチャンプに関わらない一般的なメモ
        <div className="review-meta review-edit-meta">
          <Matchup
            champs={champs}
            champ={initial.champ}
            opp={initial.opp}
            hideChamp={hideChamp}
            hideOpp={hideOpp}
            onToggleChamp={() => setHideChamp((v) => !v)}
            onToggleOpp={() => setHideOpp((v) => !v)}
          />
          <TimeInput value={time} onChange={setTime} />
        </div>
      ) : (
        <TimeInput value={time} onChange={setTime} />
      )}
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
