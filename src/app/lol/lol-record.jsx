"use client";

import { useState } from "react";
import { MenuButton } from "./lol-pick";
import { APEX, TIERS, tierIndex } from "./ranks";
import { useRecords } from "./use-records";
import "./lol.css";
import "./lol-record.css";

const DIVISIONS = [4, 3, 2, 1];
const ROMAN = { 1: "I", 2: "II", 3: "III", 4: "IV" }; // ゲームと同じ表記

const rankName = (r) => `${TIERS[tierIndex(r)]?.[1] ?? r.tier} ${ROMAN[r.division] ?? ""}`.trim();
// 段位の高さ (並べる用)
const rankOrder = (r) => tierIndex(r) * 4 + (r.division ? 4 - r.division : 0);

// ゲーム内の段位の紋章 (CommunityDragon)。余白が大きいので CSS で紋章の部分だけ見せる
const emblemUrl = (tier) =>
  `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-${tier.toLowerCase()}.png`;

function TierIcon({ tier }) {
  const name = TIERS[tierIndex({ tier })]?.[1] ?? tier;
  return (
    <span className="rec-tier" title={name}>
      <img src={emblemUrl(tier)} alt={name} />
    </span>
  );
}

const today = () => {
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
// "2025-01-05" → "2025/1/5"、今年なら "1/5"。日付のない記録は ???
function formatDay(day) {
  if (!day) return "???";
  const [y, m, d] = day.split("-").map(Number);
  return y === new Date().getFullYear() ? `${m}/${d}` : `${y}/${m}/${d}`;
}

// 日付は新しい順。日付のない記録は最初の日 (一番古い日) のすぐ隣に並べる
function sortByDay(records) {
  const created = (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at);
  const dated = records
    .filter((r) => r.reached_on)
    .sort((a, b) => a.reached_on.localeCompare(b.reached_on) || created(a, b));
  const undated = records.filter((r) => !r.reached_on).sort(created);
  return [...dated.slice(0, 1), ...undated, ...dated.slice(1)].reverse();
}

// 段位ごとにまとめる。高い段位から
function groupByRank(records) {
  const groups = new Map();
  for (const r of records) {
    const key = rankName(r);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups]
    .map(([name, list]) => ({
      name,
      order: rankOrder(list[0]),
      records: sortByDay(list),
    }))
    .sort((a, b) => b.order - a.order);
}

// 段位に到達した日と回数。アカウントも記録もすべて手入力 (OP.GG は使わない)
export function LolRecord() {
  const {
    accounts,
    records,
    signedOut,
    error,
    addAccount,
    renameAccount,
    removeAccount,
    addRecord,
    removeRecord,
  } = useRecords();
  const [selectedId, setSelectedId] = useState(null);
  const account = accounts?.find((a) => a.id === selectedId) ?? accounts?.[0];
  const own = (records ?? []).filter((r) => r.account_id === account?.id);

  return (
    <main className="stat-main">
      <h1 style={{ fontSize: 24, margin: "16px 0 4px" }}>LoL 段位の記録</h1>
      <p className="label" style={{ margin: "0 0 12px" }}>
        段位に到達した日と回数 (手入力)
      </p>
      {error && <p className="rec-error">エラー: {error}</p>}
      {signedOut ? (
        <p className="label">使うにはログインしてください</p>
      ) : !accounts ? (
        !error && <p className="label">読み込み中…</p>
      ) : (
        <>
          <div className="rec-accounts" role="group" aria-label="アカウント">
            {accounts.map((a) => (
              <button
                key={a.id}
                className={a === account ? "toggle-on" : ""}
                aria-pressed={a === account}
                onClick={() => setSelectedId(a.id)}
              >
                {a.name}
              </button>
            ))}
            {account && (
              <MenuButton
                title="アカウントの操作"
                items={[
                  {
                    label: "名前を変更",
                    onClick: () => {
                      const name = window.prompt("アカウント名", account.name)?.trim();
                      if (name && name !== account.name) renameAccount(account.id, name);
                    },
                  },
                  {
                    label: "削除",
                    danger: true,
                    onClick: () =>
                      window.confirm(
                        `${account.name} を削除しますか？記録 ${own.length}件も消えます`
                      ) && removeAccount(account.id),
                  },
                ]}
              />
            )}
          </div>
          <AccountForm
            onAdd={async (name) => {
              const added = await addAccount(name);
              if (added) setSelectedId(added.id);
              return !!added;
            }}
          />
          {account && (
            <>
              <RecordForm onAdd={(input) => addRecord({ account_id: account.id, ...input })} />
              <RecordTable
                key={account.id}
                records={own}
                onRemove={(r) =>
                  window.confirm(`${rankName(r)} ${formatDay(r.reached_on)} を削除しますか？`) &&
                  removeRecord(r.id)
                }
              />
            </>
          )}
        </>
      )}
    </main>
  );
}

function AccountForm({ onAdd }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="rec-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving || !name.trim()) return;
        setSaving(true);
        if (await onAdd(name.trim())) setName("");
        setSaving(false);
      }}
    >
      <input
        className="rec-account-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="アカウントの ID (名前#タグ)"
        aria-label="アカウントの ID"
      />
      <button disabled={saving || !name.trim()}>アカウント追加</button>
    </form>
  );
}

function RecordForm({ onAdd }) {
  const [tier, setTier] = useState("GOLD");
  const [division, setDivision] = useState(4);
  const [day, setDay] = useState(today);
  const [noDay, setNoDay] = useState(false); // 日付のない記録 (??? と出す)
  const [saving, setSaving] = useState(false);
  const apex = tierIndex({ tier }) >= APEX; // マスター以上は IV〜I がない
  return (
    <form
      className="card rec-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving || !(day || noDay)) return;
        setSaving(true);
        await onAdd({ tier, division: apex ? null : division, reached_on: noDay ? null : day });
        setSaving(false);
      }}
    >
      <div className="rec-tiers" role="group" aria-label="段位">
        {TIERS.map(([id]) => (
          <button
            key={id}
            type="button"
            className={id === tier ? "toggle-on" : ""}
            aria-pressed={id === tier}
            onClick={() => setTier(id)}
          >
            <TierIcon tier={id} />
          </button>
        ))}
      </div>
      {!apex && (
        <select
          value={division}
          onChange={(e) => setDivision(Number(e.target.value))}
          aria-label="ディビジョン"
        >
          {DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {ROMAN[d]}
            </option>
          ))}
        </select>
      )}
      <input
        type="date"
        value={day}
        disabled={noDay}
        onChange={(e) => setDay(e.target.value)}
        aria-label="到達した日"
      />
      <label className="rec-no-day">
        <input type="checkbox" checked={noDay} onChange={(e) => setNoDay(e.target.checked)} />
        日付なし
      </label>
      <button className="primary" disabled={saving || !(day || noDay)}>
        記録する
      </button>
    </form>
  );
}

function RecordTable({ records, onRemove }) {
  if (!records.length) return <p className="label">まだ記録がありません</p>;
  return (
    <table className="rec-table">
      <thead>
        <tr>
          <th>段位</th>
          <th>回数</th>
          <th>到達した日 (押すと削除)</th>
        </tr>
      </thead>
      <tbody>
        {groupByRank(records).map((g) => (
          <tr key={g.name}>
            <th scope="row">
              <span className="rec-rank">
                <TierIcon tier={g.records[0].tier} />
                {ROMAN[g.records[0].division]}
              </span>
            </th>
            <td>{g.records.length}回</td>
            <td>
              <RecordDays records={g.records} onRemove={onRemove} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// 到達した日 (新しい順): 両端 = 最後と最初の日だけ出し、間は「…」を押すと全部出す
function RecordDays({ records, onRemove }) {
  const [open, setOpen] = useState(false);
  const day = (r) => (
    <button key={r.id} title="削除" onClick={() => onRemove(r)}>
      {formatDay(r.reached_on)}
    </button>
  );
  if (records.length <= 2) return <div className="rec-days">{records.map(day)}</div>;
  return (
    <div className="rec-days">
      {open ? records.map(day) : day(records[0])}
      <button
        className="rec-more"
        aria-expanded={open}
        title={open ? "最初と最後だけ表示" : "すべて表示"}
        aria-label={open ? undefined : "すべて表示"}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "閉じる" : "…"}
      </button>
      {!open && day(records.at(-1))}
    </div>
  );
}
