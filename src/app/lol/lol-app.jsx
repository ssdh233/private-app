"use client";

import { useEffect, useState } from "react";
import { LolPick } from "./lol-pick";
import { LolPool } from "../lol-pool/lol-pool";
import { LolStat } from "../lol-stat/lol-stat";
import { LolReview } from "./lol-review";
import { LolBlacklist } from "./lol-blacklist";
import "./lol.css";

// /lol の画面をタブで切り替える。選択中のタブは URL の # に持つ (#lane など)
// "/" より後ろはタブに渡す (#review/<メモの id> = review でそのメモを編集)
const TABS = [
  { id: "pick", label: "pick", Component: LolPick },
  { id: "lane", label: "lane", Component: LolStat },
  { id: "pool", label: "pool", Component: LolPool },
  { id: "review", label: "review", Component: LolReview },
  { id: "blacklist", label: "blacklist", Component: LolBlacklist },
];
const tabFromHash = () => {
  const id = window.location.hash.slice(1).split("/")[0];
  return TABS.some((t) => t.id === id) ? id : TABS[0].id;
};

export function LolApp() {
  // 静的書き出し時は # が読めないので、マウント後に反映する
  const [tab, setTab] = useState(null);
  useEffect(() => {
    const sync = () => setTab(tabFromHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const select = (id) => {
    setTab(id);
    const url = id === TABS[0].id ? window.location.pathname : `#${id}`;
    history.replaceState(null, "", url);
  };

  const Active = TABS.find((t) => t.id === tab)?.Component;
  return (
    <div className="lol-root lol-app">
      <nav className="lol-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "active" : undefined}
            onClick={() => select(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {Active && <Active />}
    </div>
  );
}
