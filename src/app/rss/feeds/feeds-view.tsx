"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BUTTON_CLASS, SELECT_CLASS, when } from "../items-view";
import { openExternal } from "../open-external";
import { disablePush, enablePush, pushState, type PushState, testPush } from "../push";
import { useFeeds } from "../use-rss";

export function FeedsView() {
  const { feeds, signedOut, loading, error, add, refresh, remove, setNotify } = useFeeds();
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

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

  const onAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setAdding(true);
    setAddError(null);
    try {
      await add(url);
      setUrl("");
    } catch (err) {
      setAddError((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section>
        <form onSubmit={onAdd} className="flex gap-2 text-sm">
          <input
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="フィードかサイトの URL"
            className={`${SELECT_CLASS} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={adding}
            className="rounded-md bg-[#257de0] px-3 py-1 font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#338ced]"
          >
            {adding ? "追加中…" : "＋ 購読"}
          </button>
        </form>
        <p className="mt-1 text-xs text-neutral-500">サイトの URL でも、ページ内のフィードを探して購読します。</p>
        {addError && <p className="mt-1 text-sm text-red-600">{addError}</p>}
      </section>

      <PushSection />

      <section>
        <h2 className="mb-2 font-semibold">購読中（{feeds.length}）</h2>
        {!feeds.length && <p className="text-sm text-neutral-500">まだありません</p>}
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {feeds.map((f) => (
            <li key={f.id} className="flex items-start gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {f.siteUrl ? (
                    <a href={f.siteUrl} target="_blank" rel="noopener noreferrer" onClick={openExternal} className="hover:underline">
                      {f.title}
                    </a>
                  ) : (
                    f.title
                  )}
                  {f.unread > 0 && <span className="ml-2 text-xs text-[#257de0]">未読 {f.unread}</span>}
                </div>
                <div className="truncate text-xs text-neutral-500">{f.url}</div>
                <div className="text-xs text-neutral-500">
                  {f.lastFetchedAt ? `取得 ${when(f.lastFetchedAt)}` : "未取得"}
                </div>
                {f.lastError && <div className="text-xs text-red-600">エラー: {f.lastError}</div>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={f.notify} onChange={(e) => setNotify(f.id, e.target.checked)} />
                  通知
                </label>
                <div className="flex gap-1">
                  <button type="button" onClick={() => refresh(f.id).catch((e) => alert(e.message))} className={`${BUTTON_CLASS} px-2 text-xs`}>
                    更新
                  </button>
                  <button
                    type="button"
                    onClick={() => confirm(`「${f.title}」の購読をやめますか？`) && remove(f.id).catch((e) => alert(e.message))}
                    className={`${BUTTON_CLASS} px-2 text-xs text-red-600`}
                  >
                    削除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const PUSH_TEXT: Record<PushState, string> = {
  checking: "確認中…",
  unsupported: "この環境ではプッシュ通知を使えません。iPhone は Safari の共有 →「ホーム画面に追加」で追加したアプリから開いてください。",
  "no-sw": "Service Worker が動いていません（本番ビルドでのみ有効）。",
  denied: "通知がブロックされています。端末の設定でこのアプリの通知を許可してください。",
  off: "この端末への通知はオフです。",
  on: "この端末に新着を通知します（15分ごとに確認）。",
};

function PushSection() {
  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);

  const run = async (fn: () => Promise<PushState | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const s = await fn();
      if (s) setState(s);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <h2 className="mb-1 font-semibold">プッシュ通知</h2>
      <p className="text-neutral-600 dark:text-neutral-400">{PUSH_TEXT[state]}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(state === "off" || state === "denied") && (
          <button type="button" disabled={busy} onClick={() => run(enablePush)} className={BUTTON_CLASS}>
            通知をオンにする
          </button>
        )}
        {state === "on" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const { sent } = await testPush();
                  setMsg(sent ? `${sent}台に送信しました` : "送信先がありません");
                })
              }
              className={BUTTON_CLASS}
            >
              テスト通知
            </button>
            <button type="button" disabled={busy} onClick={() => run(disablePush)} className={BUTTON_CLASS}>
              オフにする
            </button>
          </>
        )}
      </div>
      {msg && <p className="mt-2 text-neutral-500">{msg}</p>}
    </section>
  );
}
