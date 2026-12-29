"use client";

import { Champ } from "../lol-stat/lol-stat";
import "./lol-review.css";

const DAY = 24 * 60 * 60 * 1000;

// 「また○日後」の日数: 一回目は3日、二回目からは7日 (アーカイブするまで)
// review_at は書いた3日後から始まり、一度押すと必ず書いた6日後以降になるので、その差で見分ける
export const nextReviewDays = (m) =>
  Date.parse(m.review_at) - Date.parse(m.created_at) < 4 * DAY ? 3 : 7;

// 「また○日後」を押したときの更新内容
export const postponeReview = (m) => ({
  review_at: new Date(Date.now() + nextReviewDays(m) * DAY).toISOString(),
});

// 振り返りの時期が来ているか (アーカイブしたものはもう振り返らない)
export const isDue = (m, now) =>
  !m.archived && m.review_at != null && Date.parse(m.review_at) <= now;

// "5:30" / "5" (分) → 秒。時間なし・読めないものは試合の最後に並べる
export function gameSeconds(t) {
  const m = t.match(/^(\d+)(?:[:：](\d+))?/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : Infinity;
}
// 試合時間順。同じ時間 (時間なし同士も) は書いた順
export function compareGameTime(a, b) {
  const x = gameSeconds(a.game_time);
  const y = gameSeconds(b.game_time);
  return x === y ? Date.parse(a.created_at) - Date.parse(b.created_at) : x - y;
}

// OP.GG のポジション
export const REVIEW_POSITION = { mid: "MID", jg: "JUNGLE" };

// ロールの一般的なメモ (自チャンプを隠したもの) か
// MID / JUNGLE 以外の試合 (ARAM など) のものは両方のロールに出す
export const isGeneralNoteOf = (m, role) =>
  m.hide_champ &&
  (m.position === REVIEW_POSITION[role] ||
    !Object.values(REVIEW_POSITION).includes(m.position));

// メモを対面ごとにまとめる。対面を隠したメモ・対面のない試合のメモは「全般」
// priorityOpps (いま入力中の対面) のまとまりを全般の次に出し、残りはメモの多い順
export function groupByOpp(memos, priorityOpps = []) {
  const groups = new Map();
  for (const m of memos) {
    const opp = m.hide_opp || m.opp == null ? null : m.opp;
    if (!groups.has(opp)) groups.set(opp, []);
    groups.get(opp).push(m);
  }
  const rank = (opp) => {
    if (opp === null) return -2;
    return priorityOpps.includes(opp) ? -1 : 0;
  };
  return [...groups]
    .map(([opp, list]) => ({
      opp,
      // まとまりの中は試合時間順
      memos: list.sort(compareGameTime),
    }))
    .sort((a, b) => rank(a.opp) - rank(b.opp) || b.memos.length - a.memos.length);
}

// まとまりの見出しの中身: 「全般」か「vs 対面」
export function OppLabel({ opp, champs }) {
  if (opp === null) return "全般";
  return (
    <>
      <span className="sub">vs</span>
      <Champ champ={champs[opp]} />
    </>
  );
}

// lol pick のメモのポップアップの中に出す、review のメモ (アーカイブしていないものだけ渡す)。「編集」は review タブのそのメモへのリンク
// 振り返りの時期が来たメモにはマークと「アーカイブ」「また○日後」を出す (onUpdate があるとき)
export function ReviewNotesList({ memos, champs, priorityOpps = [], now, onUpdate }) {
  if (!memos.length) return null;
  const groups = groupByOpp(memos, priorityOpps);
  return (
    <div className="review-notes">
      <p className="label" style={{ margin: "0 0 8px" }}>
        レビュー (アーカイブしたものは除く。「編集」で review タブへ)
      </p>
      {groups.map((g) => (
    <section key={g.opp ?? "general"} className="review-notes-group">
      <h3 className="review-notes-title">
        <OppLabel opp={g.opp} champs={champs} />
        {priorityOpps.includes(g.opp) && <span className="review-general">対面中</span>}
      </h3>
      <ul className="review-memos">
        {g.memos.map((m) => {
          const due = onUpdate && now != null && isDue(m, now);
          return (
            <li
              key={m.id}
              className={[m.important && "important", due && "due"].filter(Boolean).join(" ")}
            >
              <div className="review-body">
                <div className="review-meta">
                  {m.game_time && <b className="review-time">{m.game_time}</b>}
                  <span className="review-genre">{m.genre}</span>
                  {due && <span className="review-due-mark">振り返り</span>}
                  <a className="review-edit-link" href={`#review/${encodeURIComponent(m.id)}`}>
                    編集
                  </a>
                </div>
                <div className="review-detail">{m.detail}</div>
                {due && (
                  <div className="review-due-actions" role="group" aria-label="振り返り">
                    <button onClick={() => onUpdate(m.id, { archived: true })}>
                      アーカイブ
                    </button>
                    <button onClick={() => onUpdate(m.id, postponeReview(m))}>
                      また{nextReviewDays(m)}日後
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
      ))}
    </div>
  );
}
