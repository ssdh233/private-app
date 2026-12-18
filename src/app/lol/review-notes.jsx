"use client";

import { Champ } from "../lol-stat/lol-stat";
import "./lol-review.css";

// lol pick で見る review のメモ。アーカイブしていない (= まだ把握できていない) ものだけ渡す
// 対面ごとにまとめる。対面を隠したメモ・対面のない試合のメモは「全般」
// priorityOpps (いま入力中の対面) のまとまりを全般の次に出し、残りはメモの多い順
function groupByOpp(memos, priorityOpps) {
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
      // 重要を先に、新しい順
      memos: list.sort(
        (a, b) => b.important - a.important || Date.parse(b.created_at) - Date.parse(a.created_at)
      ),
    }))
    .sort((a, b) => rank(a.opp) - rank(b.opp) || b.memos.length - a.memos.length);
}

export function ReviewNotesDialog({ title, memos, champs, priorityOpps = [], onClose }) {
  const groups = groupByOpp(memos, priorityOpps);
  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>{title}</h2>
        <p className="label" style={{ margin: "0 0 12px" }}>
          review タブのメモ (アーカイブしたものは除く)。編集は review タブで
        </p>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {groups.length === 0 && (
            <p style={{ color: "#666", fontSize: 14 }}>メモはまだありません。</p>
          )}
          {groups.map((g) => (
            <section key={g.opp ?? "general"} className="review-notes-group">
              <h3 className="review-notes-title">
                {g.opp === null ? (
                  "全般"
                ) : (
                  <>
                    <span className="sub">vs</span>
                    <Champ champ={champs[g.opp]} />
                    {priorityOpps.includes(g.opp) && (
                      <span className="review-general">対面中</span>
                    )}
                  </>
                )}
              </h3>
              <ul className="review-memos">
                {g.memos.map((m) => (
                  <li key={m.id} className={m.important ? "important" : undefined}>
                    <div className="review-body">
                      <div className="review-meta">
                        {m.game_time && <b className="review-time">{m.game_time}</b>}
                        <span className="review-genre">{m.genre}</span>
                      </div>
                      <div className="review-detail">{m.detail}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <button className="primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
