"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSession } from "@/lib/use-session";
import { openExternal } from "./open-external";
import { type Item, useFeeds, useItems } from "./use-rss";

export const SELECT_CLASS =
  "rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700 dark:bg-neutral-950";
export const BUTTON_CLASS =
  "rounded-md border border-neutral-300 px-3 py-1 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-900";

/** "5分前" within a day, then "12/10 21:05", then "2025/12/10". */
export function when(iso: string) {
  const t = new Date(iso);
  const diff = Date.now() - t.getTime();
  if (diff < 60_000) return "今";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}分前`;
  if (diff < 24 * 3600_000) return `${Math.floor(diff / 3600_000)}時間前`;
  const pad = (n: number) => String(n).padStart(2, "0");
  return t.getFullYear() === new Date().getFullYear()
    ? `${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`
    : `${t.getFullYear()}/${t.getMonth() + 1}/${t.getDate()}`;
}

export function ItemsView() {
  const session = useSession();
  const { feeds, signedOut, loading, error, adjustUnread, refresh } = useFeeds();
  const [feedId, setFeedId] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const items = useItems(session?.user.id, feedId, unreadOnly, adjustUnread);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const feedById = useMemo(() => new Map((feeds ?? []).map((f) => [f.id, f])), [feeds]);
  const total = (feeds ?? []).reduce((n, f) => n + f.unread, 0);

  if (signedOut)
    return (
      <p className="text-sm text-neutral-500">
        <Link href="/login" className="underline underline-offset-4">
          ログイン
        </Link>
        すると使えます
      </p>
    );
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (loading || !feeds) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!feeds.length)
    return (
      <p className="text-sm text-neutral-500">
        まだ購読がありません。
        <Link href="/rss/feeds" className="underline underline-offset-4">
          購読・通知
        </Link>
        から追加してください。
      </p>
    );

  const onRefresh = async () => {
    setBusy(true);
    setNote(null);
    try {
      const added = await refresh(feedId ?? undefined);
      await items.reload();
      setNote(added ? `${added}件の新着` : "新着なし");
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select
          aria-label="フィード"
          value={feedId ?? ""}
          onChange={(e) => setFeedId(e.target.value || null)}
          className={`${SELECT_CLASS} min-w-0 flex-1`}
        >
          <option value="">すべて（{total}）</option>
          {feeds.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}（{f.unread}）
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
          未読のみ
        </label>
        <button type="button" onClick={onRefresh} disabled={busy} className={BUTTON_CLASS}>
          {busy ? "更新中…" : "更新"}
        </button>
        <button
          type="button"
          onClick={() => {
            const n = feedId ? feedById.get(feedId)?.unread ?? 0 : total;
            if (n && confirm(`${n}件を既読にしますか？`)) items.markAllRead();
          }}
          className={BUTTON_CLASS}
        >
          全部既読
        </button>
      </div>
      {note && <p className="mt-2 text-sm text-neutral-500">{note}</p>}
      {items.error && <p className="mt-2 text-sm text-red-600">{items.error}</p>}

      {!items.items ? (
        <p className="mt-4 text-sm text-neutral-500">読み込み中…</p>
      ) : !items.items.length ? (
        <p className="mt-4 text-sm text-neutral-500">{unreadOnly ? "未読はありません" : "記事がありません"}</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
          {items.items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              feedTitle={feedId ? null : feedById.get(item.feedId)?.title ?? ""}
              onRead={(read) => items.markRead(item, read)}
            />
          ))}
        </ul>
      )}
      {items.hasMore && (
        <button type="button" onClick={items.more} className={`${BUTTON_CLASS} mt-3 w-full text-sm`}>
          もっと見る
        </button>
      )}
    </>
  );
}

function ItemRow({ item, feedTitle, onRead }: { item: Item; feedTitle: string | null; onRead: (read: boolean) => void }) {
  return (
    <li className={`flex gap-3 py-3 ${item.read ? "opacity-55" : ""}`}>
      <a
        href={item.link ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          onRead(true);
          openExternal(e);
        }}
        className="flex min-w-0 flex-1 gap-3"
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs text-neutral-500">
            {feedTitle && <span>{feedTitle} · </span>}
            {when(item.publishedAt)}
          </div>
          <div className={`mt-0.5 leading-snug ${item.read ? "" : "font-semibold"}`}>{item.title || "（無題）"}</div>
          {item.summary && (
            <p className="mt-1 line-clamp-2 text-sm text-neutral-600 dark:text-neutral-400">{item.summary}</p>
          )}
        </div>
        {item.image && (
          // eslint-disable-next-line @next/next/no-img-element -- external, arbitrary hosts
          <img
            src={item.image}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(e) => (e.currentTarget.style.display = "none")}
            className="size-16 shrink-0 rounded object-cover"
          />
        )}
      </a>
      <button
        type="button"
        onClick={() => onRead(!item.read)}
        aria-label={item.read ? "未読にする" : "既読にする"}
        title={item.read ? "未読にする" : "既読にする"}
        className="shrink-0 self-start px-1 text-lg leading-none text-[#257de0]"
      >
        {item.read ? "○" : "●"}
      </button>
    </li>
  );
}
