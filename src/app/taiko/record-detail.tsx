"use client";

import { useEffect, useState } from "react";
import { formatTime } from "./format-time";
import { kaCount, kaLabel, sameCounts, sameLabel, shownTitle } from "./group";
import { type RecordFields, RecordForm } from "./record-form";
import { deleteRecord, loadImage, type TaikoRecord, updateRecord } from "./use-taiko";

const BUTTON = "rounded-md border border-neutral-300 px-3 py-1 disabled:opacity-50 dark:border-neutral-700";

/** Below the row of a song: its results to choose from, and the open one with its screenshot. */
export function SongDetail({
  group,
  open,
  onOpen,
  onChanged,
}: {
  /** Every result of the song, best first. */
  group: TaikoRecord[];
  open: TaikoRecord;
  onOpen: (id: string) => void;
  onChanged: () => Promise<void>;
}) {
  return (
    <>
      {group.length > 1 && <GroupResults group={group} openId={open.id} onOpen={onOpen} />}
      <RecordDetail key={open.id} record={open} onChanged={onChanged} />
    </>
  );
}

const LINK = "py-1 text-[#257de0] underline underline-offset-4 dark:text-[#338ced]";

/**
 * Every result of one song, best first: "8 < 13*2 < 12(1)", where 13*2 is two results with the same 可 and 不可.
 * Those are told apart by their dates, in a second line. The one shown below is marked.
 */
function GroupResults({
  group,
  openId,
  onOpen,
}: {
  group: TaikoRecord[];
  openId: string;
  onOpen: (id: string) => void;
}) {
  const same = sameCounts(group);
  const openSame = same.find((s) => s.some((r) => r.id === openId))!;
  return (
    <div className="mb-2 px-1 text-sm tabular-nums">
      <ol className="flex flex-wrap items-baseline">
        {same.map((s, i) => {
          const text = sameLabel(s);
          return (
            <li key={kaLabel(s[0])}>
              {i > 0 && (
                <span className="px-2 text-neutral-500">{kaCount(same[i - 1][0]) === kaCount(s[0]) ? "=" : "<"}</span>
              )}
              {s === openSame ? (
                <span aria-current="true" className="py-1 font-semibold">
                  {text}
                </span>
              ) : (
                <button type="button" onClick={() => onOpen(s[0].id)} className={LINK}>
                  {text}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {openSame.length > 1 && (
        <ul aria-label={`${kaLabel(openSame[0])} の日付`} className="mt-1 flex flex-wrap items-baseline gap-x-4 text-xs">
          {openSame.map((r) => (
            <li key={r.id}>
              {r.id === openId ? (
                <span aria-current="true" className="py-1 font-semibold">
                  {formatTime(r.played_at)}
                </span>
              ) : (
                <button type="button" onClick={() => onOpen(r.id)} className={LINK}>
                  {formatTime(r.played_at)}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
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
    if (window.confirm(`「${shownTitle(r)}」の記録を削除しますか？\n画像は Google Drive のゴミ箱に移動します。`))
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
            {r.cleared === false && "未クリア・"}
            {r.shinuchi ? "真打" : "真打なし"}・スコア{r.score.toLocaleString()}・良{r.ryou ?? "?"}・最大コンボ{r.combo ?? "?"}・連打{r.renda ?? "?"}・
            {formatTime(r.played_at)}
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
        <img src={url} alt={`${shownTitle(r)} のリザルト`} className="w-full rounded" />
      ) : (
        <div className="flex aspect-video items-center justify-center rounded bg-neutral-100 text-neutral-500 dark:bg-neutral-900">
          読み込み中…
        </div>
      )}
    </div>
  );
}
