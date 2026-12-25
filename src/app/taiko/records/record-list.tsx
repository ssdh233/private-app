"use client";

import { useEffect, useMemo, useState } from "react";
import { groupRecords, kaCount } from "../group";
import { type RecordFields, RecordForm } from "../record-form";
import { formatTime, SignInPrompt } from "../taiko-nav";
import { deleteRecord, loadImage, type TaikoRecord, updateRecord, useRecords } from "../use-taiko";

const BUTTON = "rounded-md border border-neutral-300 px-3 py-1 disabled:opacity-50 dark:border-neutral-700";

export function RecordList() {
  const { signedOut, records, error, reload } = useRecords();
  /** The result shown in detail; its song is the one that is open. */
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = useMemo(() => groupRecords(records ?? []), [records]);

  if (signedOut) return <SignInPrompt />;
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!records) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!records.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;

  return (
    <ul className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
      {groups.map((group) => {
        const best = group[0];
        const open = group.find((r) => r.id === openId);
        return (
          <li key={best.id}>
            <button
              type="button"
              aria-expanded={!!open}
              onClick={() => setOpenId(open ? null : best.id)}
              className="flex w-full flex-wrap items-baseline gap-x-3 px-1 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{best.title}</span>
              <span className="font-semibold tabular-nums">{best.score.toLocaleString()}</span>
              <span className="w-full text-xs text-neutral-500">
                {[
                  best.genre,
                  `${best.difficulty ?? ""}${best.level ? `★${best.level}` : ""}`,
                  counts(best),
                  best.shinuchi ? "真打" : "真打なし",
                  formatTime(best.played_at),
                ]
                  .filter(Boolean)
                  .join("・")}
              </span>
            </button>
            {open && (
              <>
                {group.length > 1 && <GroupResults group={group} openId={open.id} onOpen={setOpenId} />}
                <RecordDetail key={open.id} record={open} onChanged={reload} />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const counts = (r: TaikoRecord) => `良${r.ryou ?? "?"} 可${r.ka ?? "?"} 不可${r.fuka ?? "?"}`;

/** Every result of one song, best first; the one shown below is marked. */
function GroupResults({
  group,
  openId,
  onOpen,
}: {
  group: TaikoRecord[];
  openId: string;
  onOpen: (id: string) => void;
}) {
  return (
    <ol className="mb-2 px-1 text-xs">
      {group.map((r) => {
        const ka = kaCount(r);
        const text = `可換算${ka === Infinity ? "?" : ka}（${counts(r)}）・${r.score.toLocaleString()}・${formatTime(r.played_at)}`;
        return (
          <li key={r.id} className="py-0.5">
            {r.id === openId ? (
              <span aria-current="true" className="font-semibold">
                ▶ {text}
              </span>
            ) : (
              <button type="button" onClick={() => onOpen(r.id)} className="text-left underline underline-offset-4">
                {text}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function RecordDetail({ record: r, onChanged }: { record: TaikoRecord; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);

  const change = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setChangeError(null);
    try {
      await run();
      await onChanged();
      setEditing(false);
    } catch (e) {
      setChangeError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (fields: RecordFields) => change(() => updateRecord(r.id, { ...fields, played_at: r.played_at }));
  const remove = () => {
    if (window.confirm(`「${r.title}」の記録を削除しますか？\n画像は Google Drive のゴミ箱に移動します。`))
      change(() => deleteRecord(r.id));
  };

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
      {editing ? (
        <div className="mb-3">
          <RecordForm initial={r} saving={busy} error={changeError} onSave={save}>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={BUTTON}>
              キャンセル
            </button>
          </RecordForm>
        </div>
      ) : (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="mr-auto text-xs text-neutral-500">
            最大コンボ{r.combo ?? "?"}・連打{r.renda ?? "?"}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setChangeError(null);
              setEditing(true);
            }}
            className={BUTTON}
          >
            編集
          </button>
          <button type="button" disabled={busy} onClick={remove} className={`${BUTTON} text-red-600`}>
            {busy ? "削除中…" : "削除"}
          </button>
          {changeError && <p className="w-full text-red-600">削除できませんでした: {changeError}</p>}
        </div>
      )}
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
