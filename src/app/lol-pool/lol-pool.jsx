"use client";

import { useEffect, useMemo, useState } from "react";
import data from "./counters.json";
import "../lol/lol.css";
import "./lol-pool.css";

// プールに入れたチャンピオンのうち、相手ごとに一番勝率の高いものを採用して、
// それでも THRESHOLD% 以下しか出ない相手 (= プールで対処できない相手) を並べる。
const STORE_KEY = "lol-pool-v1";
const DEFAULT_THRESHOLD = 49.5;
const DEFAULT_MIN_GAMES = 100;
const GOOD_WR = 51; // 次の候補: 表示中の相手にこれ以上勝てるか
const POPUP_SIZE = 15; // ホバー時に出すカウンターの数

const { champions, matchups } = data;
const KEYS = Object.keys(matchups).sort((a, b) =>
  champions[a].ja.localeCompare(champions[b].ja, "ja")
);

const iconUrl = (k) =>
  `https://ddragon.leagueoflegends.com/cdn/${data.ddragon}/img/champion/${champions[k].id}.png`;

// p で e と戦ったときの [試合数, p の勝率%]。p のページになければ e のページを反転
function matchup(p, e) {
  const a = matchups[p]?.[e];
  if (a) return [a[0], (a[1] / a[0]) * 100];
  const b = matchups[e]?.[p];
  if (b) return [b[0], 100 - (b[1] / b[0]) * 100];
  return [0, null];
}

// pool に対する各相手の評価。best = 一番勝率の高いプールのチャンピオン
function evaluate(pool, minGames) {
  return KEYS.filter((e) => !pool.includes(e)).map((e) => {
    const vs = pool
      .map((p) => {
        const [play, wr] = matchup(p, e);
        return { p, play, wr };
      })
      .filter((x) => x.wr != null && x.play >= minGames);
    const best = vs.reduce((m, x) => (!m || x.wr > m.wr ? x : m), null);
    return { e, vs, best };
  });
}

const threatsOf = (rows, threshold) =>
  rows.filter((r) => r.best && r.best.wr <= threshold).sort((a, b) => a.best.wr - b.best.wr);

// ひらがな → カタカナ (日本語名の検索用)
const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const matches = (k, q) => {
  if (!q) return true;
  const c = champions[k];
  const n = q.toLowerCase();
  return c.en.toLowerCase().includes(n) || k.includes(n) || c.ja.includes(kata(q));
};

const wrClass = (wr) =>
  wr >= 53 ? "b-bigwin" : wr >= 51 ? "b-win" : wr > 49 ? "b-even" : wr > 47 ? "b-lose" : "b-biglose";

export function LolPool() {
  const [pool, setPool] = useState([]);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [minGames, setMinGames] = useState(DEFAULT_MIN_GAMES);
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(STORE_KEY));
    } catch {}
    // localStorage はクライアントでしか読めないのでマウント後に復元する
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (Array.isArray(s?.pool)) setPool(s.pool.filter((k) => matchups[k]));
    if (typeof s?.threshold === "number") setThreshold(s.threshold);
    if (typeof s?.minGames === "number") setMinGames(s.minGames);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORE_KEY, JSON.stringify({ pool, threshold, minGames }));
  }, [loaded, pool, threshold, minGames]);

  const add = (k) => {
    setPool((p) => (p.includes(k) ? p : [...p, k]));
    setQuery("");
  };
  const remove = (k) => setPool((p) => p.filter((x) => x !== k));

  const rows = useMemo(() => evaluate(pool, minGames), [pool, minGames]);
  const threats = useMemo(() => threatsOf(rows, threshold), [rows, threshold]);
  const noData = rows.filter((r) => !r.best);

  // 次に足すと残りが一番減るチャンピオン
  // 表示中の相手 (threats) のうち、勝率 GOOD_WR% 以上を出せる数が多いチャンピオン
  const suggestions = useMemo(() => {
    if (!threats.length) return [];
    return KEYS.filter((c) => !pool.includes(c))
      .map((c) => ({
        c,
        n: threats.filter(({ e }) => {
          const [play, wr] = matchup(c, e);
          return wr != null && play >= minGames && wr >= GOOD_WR;
        }).length,
      }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 8);
  }, [pool, threats, minGames]);

  // チャンピオン単体で勝率 threshold% 以下になる相手の数
  const badCount = useMemo(
    () =>
      Object.fromEntries(
        KEYS.map((k) => [k, threatsOf(evaluate([k], minGames), threshold).length])
      ),
    [minGames, threshold]
  );

  const candidates = KEYS.filter((k) => !pool.includes(k) && matches(k, query.trim()));

  return (
    <div className="lol-root">
      <main className="pool-main">
        <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL チャンピオンプール</h1>
        <p className="label" style={{ margin: "0 0 12px" }}>
          OP.GG · MID · パッチ {data.patch} · {data.tier.replace("_plus", "+")} · 相手ごとにプール内で一番勝率の高いチャンピオンを採用
        </p>

        <section>
          <h2>プール ({pool.length})</h2>
          {pool.length ? (
            <ul className="pool-chips">
              {pool.map((k) => (
                <li key={k}>
                  <span
                    className="pool-hover"
                    onMouseEnter={() => setHover(`pool:${k}`)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => setHover((h) => (h === `pool:${k}` ? null : `pool:${k}`))}
                  >
                    <Champ k={k} />
                    {hover === `pool:${k}` && (
                      <CounterPopup e={k} pool={pool} minGames={minGames} onAdd={add} mine />
                    )}
                  </span>
                  <span className="pool-bad" title={`単体で${threshold}%以下の相手`}>{badCount[k]}</span>
                  <button className="link-button" onClick={() => remove(k)} aria-label="削除">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="label">下からチャンピオンを追加</p>
          )}
          {pool.length > 0 && (
            <button className="pool-clear" onClick={() => setPool([])}>
              クリア
            </button>
          )}
        </section>

        <section>
          <h2>追加 <span className="sub">(数字 = 単体で {threshold}% 以下の相手の数)</span></h2>
          <input
            className="pool-search"
            placeholder="検索 (Ahri / アーリ / あーり)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && candidates.length && add(candidates[0])}
          />
          <ul className="pool-grid">
            {candidates.map((k) => (
              <li key={k}>
                <button onClick={() => add(k)} title={`${champions[k].en} · 単体で${threshold}%以下の相手 ${badCount[k]}体`}>
                  <img src={iconUrl(k)} alt="" width={40} height={40} />
                  <span>
                    {champions[k].ja} <span className="pool-bad">{badCount[k]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>
            {threshold}% 以下の相手{pool.length ? ` (${threats.length})` : ""}
          </h2>
          <div className="pool-settings">
            <label>
              <span className="label">しきい値</span>
              <input
                type="number"
                step="0.5"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
              />
              %
            </label>
            <label>
              <span className="label">最低試合数</span>
              <input
                type="number"
                step="50"
                min="0"
                value={minGames}
                onChange={(e) => setMinGames(Number(e.target.value))}
              />
            </label>
          </div>

          {!pool.length ? (
            <p className="label">プールが空です</p>
          ) : !threats.length ? (
            <p className="label">なし 🎉</p>
          ) : (
            <ul className="pool-threats">
              {threats.map(({ e, vs, best }) => (
                <li key={e}>
                  <span
                    className="pool-hover"
                    onMouseEnter={() => setHover(e)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => setHover((h) => (h === e ? null : e))}
                  >
                    <Champ k={e} />
                    {hover === e && (
                      <CounterPopup e={e} pool={pool} minGames={minGames} onAdd={add} />
                    )}
                  </span>
                  <b className={wrClass(best.wr)}>{best.wr.toFixed(1)}%</b>
                  <span className="pool-vs">
                    {[...vs]
                      .sort((a, b) => b.wr - a.wr)
                      .map((x) => (
                        <span key={x.p} title={`${champions[x.p].ja} vs ${champions[e].ja}: ${x.play}試合`}>
                          <img src={iconUrl(x.p)} alt="" width={18} height={18} />
                          <span className={wrClass(x.wr)}>{x.wr.toFixed(1)}</span>
                        </span>
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {pool.length > 0 && noData.length > 0 && (
            <p className="sub" style={{ marginTop: 8 }}>
              データ不足 ({minGames}試合未満): {noData.map((r) => champions[r.e].ja).join("、")}
            </p>
          )}
        </section>

        {suggestions.length > 0 && (
          <section>
            <h2>次の候補 (表示中の相手に {GOOD_WR}% 以上の数)</h2>
            <ul className="pool-chips">
              {suggestions.map(({ c, n }) => (
                <li key={c}>
                  <button className="link-button pool-suggest" onClick={() => add(c)}>
                    <Champ k={c} /> <b>{n}/{threats.length}</b>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

// 相手 e に勝率の高い順 (プール外も含む全チャンピオン)。クリックでプールに追加
// mine のときは逆に、e (プールのチャンピオン) が GOOD_WR% 以上の相手を全部。
// プールで e より前のチャンピオンがすでに GOOD_WR% 以上の相手は暗くする
const beats = (p, c, minGames) => {
  const [play, wr] = matchup(p, c);
  return wr != null && play >= minGames && wr >= GOOD_WR;
};

function CounterPopup({ e, pool, minGames, onAdd, mine = false }) {
  const earlier = mine ? pool.slice(0, pool.indexOf(e)) : [];
  const list = KEYS.filter((c) => c !== e)
    .map((c) => {
      const [play, wr] = mine ? matchup(e, c) : matchup(c, e);
      return { c, play, wr };
    })
    .filter((x) => x.wr != null && x.play >= minGames && (!mine || x.wr >= GOOD_WR))
    .sort((a, b) => b.wr - a.wr)
    .slice(0, mine ? undefined : POPUP_SIZE)
    .map((x) => ({ ...x, covered: earlier.find((p) => beats(p, x.c, minGames)) }));
  return (
    <div className="pool-popup" onClick={(ev) => ev.stopPropagation()}>
      <div className="sub">
        {mine ? `${champions[e].ja} が ${GOOD_WR}% 以上の相手 (${list.length})` : `vs ${champions[e].ja} 勝率順`}
      </div>
      <ol>
        {list.map(({ c, play, wr, covered }) => (
          <li
            key={c}
            className={
              mine ? `no-add${covered ? " covered" : ""}` : pool.includes(c) ? "in-pool" : ""
            }
            title={`${play}試合${
              covered
                ? ` · ${champions[covered].ja}で対応済み`
                : mine || pool.includes(c)
                  ? ""
                  : " · クリックで追加"
            }`}
            onClick={() => !mine && !pool.includes(c) && onAdd(c)}
          >
            <Champ k={c} />
            <span className={wrClass(wr)}>{wr.toFixed(1)}%</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Champ({ k }) {
  return (
    <span className="pool-champ">
      <img src={iconUrl(k)} alt="" width={24} height={24} />
      {champions[k].ja}
    </span>
  );
}
