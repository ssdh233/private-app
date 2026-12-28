"use client";

import { useEffect, useMemo, useState } from "react";
import { formatTime } from "./format-time";
import { chartKey, groupRecords, kaColor, kaCount, kaLabel, sameCounts, shownTitle } from "./group";
import { type RecordFields, RecordForm } from "./record-form";
import { SongTimer } from "./song-timer";
import { chartOf, omoteLabel, songBpm, songLevel } from "./songs";
import { SignInPrompt } from "./taiko-nav";
import { usePlayTimes } from "./use-play-times";
import { deleteRecord, loadImage, type TaikoRecord, updateRecord, useRecords } from "./use-taiko";
import { zenryoLabel } from "./zenryo/tables";

const BUTTON = "rounded-md border border-neutral-300 px-3 py-1 disabled:opacity-50 dark:border-neutral-700";

export function RecordList() {
  const { signedOut, records, error, reload } = useRecords();
  const playTimes = usePlayTimes();
  /** The result shown in detail; its song is the one that is open. */
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = useMemo(() => groupRecords(records ?? []), [records]);

  if (signedOut) return <SignInPrompt />;
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!records) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!records.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;

  return (
    <>
      {playTimes.error && <p className="mb-2 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>}
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {groups.map((group) => {
          const best = group[0];
          const open = group.find((r) => r.id === openId);
          const level = best.level ?? songLevel(best.title, best.difficulty);
          const bpm = songBpm(best.title);
          return (
            <li key={best.id}>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={!!open}
                  onClick={() => setOpenId(open ? null : best.id)}
                  className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 px-1 py-2 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <span className={`min-w-0 flex-1 truncate font-semibold ${kaColor(best)}`}>{shownTitle(best)}</span>
                  <span className="w-full text-xs text-neutral-500">
                    {[
                      best.genre,
                      // Nearly everything is played on おに, so only the others are named.
                      `${best.difficulty === "おに" ? "" : (best.difficulty ?? "")}${level ? `★${level}` : ""}`,
                      omoteLabel(best.title, best.difficulty),
                      bpm && `BPM ${bpm}`,
                      zenryoLabel(chartOf(best.title, best.difficulty)),
                      formatTime(best.played_at),
                    ]
                      .filter(Boolean)
                      .join("・")}
                  </span>
                </button>
                <SongTimer
                  chart={chartKey(best.title, best.difficulty)}
                  title={shownTitle(best)}
                  playTimes={playTimes}
                />
                {/* Opens the song like the rest of the row, for the pointer only. */}
                <span
                  onClick={() => setOpenId(open ? null : best.id)}
                  className={`min-w-14 shrink-0 cursor-pointer py-2 pr-1 text-right text-sm font-semibold tabular-nums ${kaColor(best)}`}
                >
                  {kaLabel(best)}
                </span>
              </div>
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
          const text = kaLabel(s[0]) + (s.length > 1 ? `*${s.length}` : "");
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
