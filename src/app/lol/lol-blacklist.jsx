"use client";

import { useEffect, useState } from "react";
import { Champ } from "../lol-stat/lol-stat";
import { AutoTextarea, MenuButton } from "./lol-pick";
import {
  fetchChampions,
  fetchProfile,
  fetchPuuid,
  fetchRecentPlayers,
  fetchSummoner,
  renewSummoner,
} from "./summoner";
import { useBlacklist } from "./use-blacklist";
import "./lol.css";
import "./lol-blacklist.css";

// ランク: アイアン〜ダイヤは4段階 (各100LP)、マスター以上は LP だけ
const TIERS = [
  ["IRON", "アイアン"],
  ["BRONZE", "ブロンズ"],
  ["SILVER", "シルバー"],
  ["GOLD", "ゴールド"],
  ["PLATINUM", "プラチナ"],
  ["EMERALD", "エメラルド"],
  ["DIAMOND", "ダイヤ"],
  ["MASTER", "マスター"],
  ["GRANDMASTER", "グランドマスター"],
  ["CHALLENGER", "チャレンジャー"],
];
const APEX = TIERS.findIndex(([t]) => t === "MASTER");
const tierIndex = (r) => TIERS.findIndex(([t]) => t === r.tier);

// ランクを LP 相当の数値に (アイアン4 0LP = 0)。比べる用
function rankScore(r) {
  if (!r) return null;
  const i = tierIndex(r);
  if (i < 0) return null;
  if (i >= APEX) return APEX * 400 + r.lp;
  return i * 400 + (4 - (r.division ?? 4)) * 100 + r.lp;
}

function formatRank(r) {
  if (!r) return "ランクなし";
  const i = tierIndex(r);
  const name = TIERS[i]?.[1] ?? r.tier;
  return i >= APEX ? `${name} ${r.lp}LP` : `${name}${r.division ?? ""} ${r.lp}LP`;
}

const signed = (n) => (n > 0 ? `+${n}` : String(n));
const formatDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
};
const opggUrl = (riotId) =>
  `https://op.gg/ja/lol/summoners/jp/${encodeURIComponent(riotId.replace("#", "-"))}`;

// OP.GG に更新を頼んでから記録を取る (更新の失敗・2分の間隔待ちは無視して、今ある記録を使う)
async function freshProfile(puuid) {
  try {
    await renewSummoner(puuid);
  } catch {}
  return fetchProfile(puuid);
}

// 並べて取るのは同時に3人まで (OP.GG に負荷をかけすぎない)
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// 記録したときから今までの伸び: 最高ランク (LP 相当) と試合数の差
function growth(then, now) {
  const a = rankScore(then?.high);
  const b = rankScore(now?.high);
  return {
    rank: a == null || b == null ? null : b - a,
    games: now ? now.games - (now.season === then.season ? then.games : 0) : null,
    seasonChanged: !!now && then.season != null && now.season !== then.season,
  };
}

export function LolBlacklist() {
  const { entries, signedOut, error, add, update, remove } = useBlacklist();
  const [champs, setChamps] = useState({});
  const [adding, setAdding] = useState(false);
  // 見返す: 今の記録。{ me, them: { [puuid]: Profile | { error } } }
  const [latest, setLatest] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");

  useEffect(() => {
    fetchChampions().then(setChamps, () => {});
  }, []);

  const check = async () => {
    setChecking(true);
    setCheckError("");
    try {
      const me = await freshProfile(await fetchPuuid());
      const list = await mapLimit(entries ?? [], 3, (e) =>
        freshProfile(e.puuid).catch((err) => ({ error: err.message }))
      );
      setLatest({
        me,
        them: Object.fromEntries((entries ?? []).map((e, i) => [e.puuid, list[i]])),
      });
    } catch (e) {
      setCheckError(e.message);
    }
    setChecking(false);
  };

  // 自分のほうが伸びた人数 (最高ランクで比べる)
  const wins =
    latest &&
    (entries ?? []).filter((e) => {
      const now = latest.them[e.puuid];
      if (!now || now.error) return false;
      const mine = growth(e.me, latest.me).rank;
      const theirs = growth(e.them, now).rank;
      return mine != null && theirs != null && mine > theirs;
    }).length;

  return (
    <main className="stat-main">
      <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL ブラックリスト</h1>
      <p className="label" style={{ margin: "0 0 12px" }}>
        JP サーバーで当たったマナーの悪い人。記録したときから、自分のほうが伸びているか比べる
        (今シーズンのソロランク)
      </p>
      {error && <p className="bl-error">エラー: {error}</p>}
      {signedOut ? (
        <p className="label">使うにはログインしてください</p>
      ) : (
        <>
          <div className="stat-toolbar">
            <button className={adding ? "toggle-on" : ""} onClick={() => setAdding((v) => !v)}>
              追加
            </button>
            <button onClick={check} disabled={checking || !entries?.length}>
              {checking ? "取得中…" : "見返す"}
            </button>
          </div>
          {adding && entries && (
            <AddForm
              champs={champs}
              entries={entries}
              onAdd={async (input) => {
                const ok = await add(input);
                if (ok) setAdding(false);
                return ok;
              }}
              onCancel={() => setAdding(false)}
            />
          )}
          {checkError && <p className="bl-error">取得のエラー: {checkError}</p>}
          {latest && (
            <p className="bl-score">
              自分のほうが伸びた: <b>{wins}</b> / {entries?.length ?? 0}人
            </p>
          )}
          {entries ? (
            entries.length > 0 ? (
              <BlacklistTable
                entries={entries}
                latest={latest}
                update={update}
                remove={remove}
              />
            ) : (
              <p className="label">まだ誰もいません</p>
            )
          ) : (
            !error && <p className="label">読み込み中…</p>
          )}
        </>
      )}
    </main>
  );
}

// 1つの表: 一番上が自分、その下に記録した順で相手。伸びは記録したときから今まで
// 自分の伸びは、その人を記録したときの自分から今まで (同じ期間で比べる)
function BlacklistTable({ entries, latest, update, remove }) {
  const ordered = [...entries].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  // 見返す前は、一番新しく記録したときの自分を出す
  const meNow = latest?.me;
  const meShown = meNow ?? ordered[ordered.length - 1].me;
  return (
    <div className="bl-table-wrap">
      <table className="bl-table">
        <thead>
          <tr>
            <th>名前</th>
            <th>最高ランク</th>
            <th>試合数</th>
            <th>伸び</th>
            <th>自分の伸び</th>
          </tr>
        </thead>
        <tbody className="bl-me-row">
          <tr>
            <td>
              <b>自分</b>
              {!meNow && <div className="sub">{formatDate(meShown.at)} 時点</div>}
            </td>
            <td>{formatRank(meShown.high)}</td>
            <td>{meShown.games}</td>
            <td className="sub">-</td>
            <td className="sub">-</td>
          </tr>
        </tbody>
        {ordered.map((e) => (
          <EntryRows
            key={e.id}
            e={e}
            now={latest?.them[e.puuid]}
            meNow={meNow}
            update={update}
            remove={remove}
          />
        ))}
      </table>
    </div>
  );
}

function EntryRows({ e, now, meNow, update, remove }) {
  const [editing, setEditing] = useState(false);
  const [memo, setMemo] = useState(e.memo);
  const nowOk = now && !now.error ? now : null;
  const theirs = growth(e.them, nowOk);
  const mine = growth(e.me, meNow);
  const diff = mine.rank != null && theirs.rank != null ? mine.rank - theirs.rank : null;
  const name = nowOk?.riotId ?? e.riot_id;
  const seasonChanged = theirs.seasonChanged || mine.seasonChanged;

  return (
    <tbody className="bl-entry">
      <tr>
        <td>
          <div className="bl-name">
            <a href={opggUrl(name)} target="_blank" rel="noreferrer">
              {name}
            </a>
            <MenuButton
              items={[
                { label: "メモを編集", onClick: () => setEditing(true) },
                {
                  label: "削除",
                  danger: true,
                  onClick: () => window.confirm(`${e.riot_id} を削除しますか？`) && remove(e.id),
                },
              ]}
            />
          </div>
          <div className="sub">
            {formatDate(e.created_at)} 記録
            {name !== e.riot_id && ` · 旧 ${e.riot_id}`}
          </div>
        </td>
        <td>
          {formatRank((nowOk ?? e.them).high)}
          {nowOk && <div className="sub">記録時 {formatRank(e.them.high)}</div>}
        </td>
        <td>
          {(nowOk ?? e.them).games}
          {nowOk && <div className="sub">記録時 {e.them.games}</div>}
        </td>
        <td>
          {nowOk ? (
            <>
              {theirs.rank == null ? "-" : `${signed(theirs.rank)}LP`}
              <div className="sub">{signed(theirs.games)}試合</div>
            </>
          ) : (
            <span className="sub">{now?.error ? "取得失敗" : "見返すで取得"}</span>
          )}
        </td>
        <td className={diff == null ? undefined : diff > 0 ? "bl-win" : diff < 0 ? "bl-lose" : ""}>
          {meNow && (
            <>
              <b>{mine.rank == null ? "-" : `${signed(mine.rank)}LP`}</b>
              {seasonChanged && (
                <span className="sub" title="シーズンが変わったので、最高ランクは別シーズンどうしの比較">
                  {" "}
                  ※
                </span>
              )}
              <div className="sub">{signed(mine.games)}試合</div>
            </>
          )}
        </td>
      </tr>
      {(editing || e.memo) && (
        <tr className="bl-memo-row">
          <td colSpan={5}>
            {editing ? (
              <form
                className="bl-memo-form"
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  if (await update(e.id, { memo: memo.trim() })) setEditing(false);
                }}
              >
                <AutoTextarea rows={2} value={memo} onChange={(ev) => setMemo(ev.target.value)} />
                <button className="primary">保存</button>
                <button
                  type="button"
                  onClick={() => {
                    setMemo(e.memo);
                    setEditing(false);
                  }}
                >
                  キャンセル
                </button>
              </form>
            ) : (
              <div className="bl-memo">{e.memo}</div>
            )}
          </td>
        </tr>
      )}
    </tbody>
  );
}

// 追加: Riot ID を入れるか、直近の試合の参加者から選ぶ。保存のときに相手と自分の今の記録を取る
function AddForm({ champs, entries, onAdd, onCancel }) {
  const [riotId, setRiotId] = useState("");
  const [picked, setPicked] = useState(null); // 直近の試合から選んだ人 { puuid, riotId }
  const [memo, setMemo] = useState("");
  const [recent, setRecent] = useState(null);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const loadRecent = async () => {
    setLoadingRecent(true);
    setErr("");
    try {
      setRecent(await fetchRecentPlayers(3));
    } catch (e) {
      setErr(e.message);
    }
    setLoadingRecent(false);
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (saving || !riotId.trim()) return;
    setSaving(true);
    setErr("");
    try {
      const target = picked ?? (await fetchSummoner(riotId));
      const dup = entries.find((e) => e.puuid === target.puuid);
      if (dup) throw new Error(`${dup.riot_id} はもう記録しています`);
      const [them, me] = await Promise.all([
        freshProfile(target.puuid),
        fetchPuuid().then(freshProfile),
      ]);
      await onAdd({ puuid: target.puuid, riot_id: them.riotId, memo: memo.trim(), them, me });
    } catch (e) {
      setErr(e.message);
    }
    setSaving(false);
  };

  return (
    <form className="card bl-add" onSubmit={submit}>
      <input
        value={riotId}
        onChange={(e) => {
          setRiotId(e.target.value);
          setPicked(null);
        }}
        placeholder="Riot ID (名前#タグ)"
        aria-label="Riot ID"
      />
      <button type="button" onClick={loadRecent} disabled={loadingRecent}>
        {loadingRecent ? "読み込み中…" : "直近の試合から選ぶ"}
      </button>
      {recent && (
        <div className="bl-recent">
          {recent.map((g) => (
            <div key={g.id} className="bl-recent-game">
              <div className="label">{new Date(g.at).toLocaleString("ja-JP")}</div>
              {[true, false].map((enemy) => (
                <div key={String(enemy)} className="bl-recent-team">
                  <span className="sub">{enemy ? "敵" : "味方"}</span>
                  {g.players
                    .filter((p) => p.enemy === enemy)
                    .map((p) => (
                      <button
                        key={p.puuid}
                        type="button"
                        // 自分は見せるだけ (選べない)
                        disabled={p.me}
                        className={
                          p.me ? "bl-recent-me" : picked?.puuid === p.puuid ? "on" : undefined
                        }
                        onClick={() => {
                          setPicked({ puuid: p.puuid, riotId: p.riotId });
                          setRiotId(p.riotId);
                        }}
                      >
                        <Champ champ={champs[p.champ]} />
                        <span className="sub">{p.me ? "自分" : p.riotId}</span>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <AutoTextarea
        className="bl-add-memo"
        rows={2}
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="何があったか (任意)"
        aria-label="メモ"
      />
      {err && <p className="bl-error">{err}</p>}
      <button className="primary" disabled={saving || !riotId.trim()}>
        {saving ? "記録を取得中…" : "記録する"}
      </button>
      <button type="button" onClick={onCancel}>
        キャンセル
      </button>
    </form>
  );
}
