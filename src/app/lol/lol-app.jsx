"use client";

import { useEffect, useState } from "react";
import { LolPick, MenuButton } from "./lol-pick";
import { LolPool } from "../lol-pool/lol-pool";
import { LolReview } from "./lol-review";
import { LolBlacklist } from "./lol-blacklist";
import { LolRecord } from "./lol-record";
import "./lol.css";

// /lol の画面をタブで切り替える。選択中のタブは URL の # に持つ (#review など)
// more: 普段あまり使わないもの。「⋯」のメニューから選ぶ
// "/" より後ろはタブに渡す (#review/<メモの id> = review でそのメモを編集)
const TABS = [
  { id: "review", label: "review", Component: LolReview },
  { id: "pick", label: "pick", Component: LolPick },
  { id: "pool", label: "pool", Component: LolPool, more: true },
  { id: "blacklist", label: "blacklist", Component: LolBlacklist, more: true },
  { id: "record", label: "record", Component: LolRecord },
];
const DEFAULT_TAB = "review"; // # なしで開いたとき
const tabFromHash = () => {
  const id = window.location.hash.slice(1).split("/")[0];
  return TABS.some((t) => t.id === id) ? id : DEFAULT_TAB;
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
    const url = id === DEFAULT_TAB ? window.location.pathname : `#${id}`;
    history.replaceState(null, "", url);
  };

  const current = TABS.find((t) => t.id === tab);
  const Active = current?.Component;
  return (
    <div className="lol-root lol-app">
      <nav className="lol-tabs" role="tablist">
        {TABS.filter((t) => !t.more).map((t) => (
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
        {/* メニューの画面を開いているときは、その名前を出す */}
        <MenuButton
          className={current?.more ? "active" : ""}
          label={current?.more ? `${current.label} ⋯` : "⋯"}
          title="他の画面"
          items={TABS.filter((t) => t.more).map((t) => ({
            label: t.label,
            onClick: () => select(t.id),
          }))}
        />
      </nav>
      {Active && <Active />}
    </div>
  );
}
