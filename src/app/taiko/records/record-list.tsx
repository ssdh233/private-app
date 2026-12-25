"use client";

import { useEffect, useState } from "react";
import { formatTime, SignInPrompt } from "../taiko-nav";
import { loadImage, type TaikoRecord, useRecords } from "../use-taiko";

export function RecordList() {
  const { signedOut, records, error } = useRecords();
  const [openId, setOpenId] = useState<string | null>(null);

  if (signedOut) return <SignInPrompt />;
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!records) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!records.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;

  return (
    <ul className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
      {records.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            aria-expanded={openId === r.id}
            onClick={() => setOpenId(openId === r.id ? null : r.id)}
            className="flex w-full flex-wrap items-baseline gap-x-3 px-1 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            <span className="min-w-0 flex-1 truncate font-semibold">{r.title}</span>
            <span className="font-semibold tabular-nums">{r.score.toLocaleString()}</span>
            <span className="w-full text-xs text-neutral-500">
              {[
                r.genre,
                `${r.difficulty ?? ""}${r.level ? `★${r.level}` : ""}`,
                `良${r.ryou ?? "?"} 可${r.ka ?? "?"} 不可${r.fuka ?? "?"}`,
                r.shinuchi ? "真打" : "真打なし",
                formatTime(r.played_at),
              ]
                .filter(Boolean)
                .join("・")}
            </span>
          </button>
          {openId === r.id && <RecordDetail record={r} />}
        </li>
      ))}
    </ul>
  );
}

function RecordDetail({ record: r }: { record: TaikoRecord }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let made: string | undefined;
    loadImage(r.id).then(
      (blob) => {
        if (cancelled) return;
        made = URL.createObjectURL(new Blob([blob], { type: "image/jpeg" }));
        setUrl(made);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [r.id]);

  return (
    <div className="px-1 pb-3 text-sm">
      <p className="mb-2 text-xs text-neutral-500">
        最大コンボ{r.combo ?? "?"}・連打{r.renda ?? "?"}
      </p>
      {error ? (
        <p className="text-red-600">{error}</p>
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob from Google Drive
        <img src={url} alt={`${r.title} のリザルト`} className="w-full rounded" />
      ) : (
        <div className="flex aspect-video items-center justify-center rounded bg-neutral-100 text-neutral-500 dark:bg-neutral-900">
          読み込み中…
        </div>
      )}
    </div>
  );
}
