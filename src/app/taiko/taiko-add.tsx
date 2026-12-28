"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { shownTitle } from "./group";
import { PlayTimer } from "./play-timer";
import { type Reading, readScreenshot } from "./read-screenshot";
import { type RecordFields, RecordForm } from "./record-form";
import { formatTime, SignInPrompt } from "./taiko-nav";
import { resetTimer, timerMinutes } from "./timer";
import { findLevel, findTitle, saveRecord, type TaikoRecord, useDrive, useRecords } from "./use-taiko";

/** The 選曲 screen does not tell when its 自己ベスト was played: they all get this day. */
const BEST_PLAYED_AT = "2026-01-01T00:00:00+09:00";

/** playMinutes: the timer when the result was added; 0 for a 自己ベスト, which was not just played. */
type Shot = { image: Blob; url: string; reading: Reading; takenAt: string; playMinutes: number };
type State =
  | { step: "empty"; error?: string; savedTitle?: string }
  | { step: "reading" }
  | { step: "review"; shot: Shot };

/** Pick or paste one screenshot, check what was read, then save or discard it. */
export function TaikoAdd() {
  const { signedOut, connected, error: driveError, connect, check } = useDrive();
  const { records, reload } = useRecords();
  const [state, setState] = useState<State>({ step: "empty" });
  /** While saving, another screenshot must not replace this one. */
  const [saving, setSaving] = useState(false);
  const latest = useRef(0);

  const read = useCallback(async (file: File) => {
    const turn = ++latest.current;
    const minutes = timerMinutes();
    setState({ step: "reading" });
    let next: State;
    try {
      const shot = await readScreenshot(file);
      next = shot
        ? {
            step: "review",
            shot: {
              ...shot,
              url: URL.createObjectURL(shot.image),
              takenAt: new Date(shot.best ? BEST_PLAYED_AT : file.lastModified).toISOString(),
              playMinutes: shot.best ? 0 : minutes,
            },
          }
        : { step: "empty", error: "リザルト画面も、自己ベストのある選曲画面も見つかりません" };
    } catch (e) {
      next = { step: "empty", error: e instanceof Error ? e.message : String(e) };
    }
    if (turn === latest.current) setState(next);
    else if (next.step === "review") URL.revokeObjectURL(next.shot.url);
  }, []);

  const url = state.step === "review" ? state.shot.url : null;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  useEffect(() => {
    if (saving || signedOut) return;
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      read(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [read, saving, signedOut]);

  if (signedOut) return <SignInPrompt />;

  return (
    <>
      <PlayTimer />

      {connected === false && (
        <div className="mb-4 rounded-md border border-neutral-300 p-3 text-sm dark:border-neutral-700">
          <p>保存するには Google Drive との連携が必要です（最初の1回だけ）</p>
          {driveError && <p className="mt-1 text-red-600">{driveError}</p>}
          <button
            type="button"
            onClick={connect}
            className="mt-2 rounded-md border border-neutral-300 px-3 py-1 dark:border-neutral-700"
          >
            Google Drive と連携
          </button>
        </div>
      )}

      {state.step !== "review" && (
        <div className="text-sm">
          <label className="inline-block cursor-pointer rounded-md bg-[#257de0] px-3 py-1 font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 hover:opacity-90 dark:bg-[#338ced]">
            スクショを選ぶ
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // the same file can be picked again
                if (file) read(file);
              }}
            />
          </label>
          <span className="ml-3 text-neutral-500">
            {state.step === "reading" ? "読み取り中…" : "または Ctrl+V で貼り付け"}
          </span>
          {state.step === "empty" && state.error && <p className="mt-3 text-red-600">{state.error}</p>}
          {state.step === "empty" && state.savedTitle && (
            <p className="mt-3">
              「{state.savedTitle}」を保存しました（
              <Link href="/taiko/records" className="underline underline-offset-4">
                一覧を見る
              </Link>
              ）
            </p>
          )}
        </div>
      )}

      {state.step === "review" && (
        <Review
          key={state.shot.url}
          shot={state.shot}
          records={records ?? []}
          canSave={!!connected}
          saving={saving}
          setSaving={setSaving}
          onSaved={(savedTitle) => {
            // The next song starts from 00:00.
            if (state.shot.playMinutes > 0) resetTimer();
            setState({ step: "empty", savedTitle });
            reload();
          }}
          onDiscard={() => setState({ step: "empty" })}
          onFailed={check}
        />
      )}
    </>
  );
}

function Review({
  shot,
  records,
  canSave,
  saving,
  setSaving,
  onSaved,
  onDiscard,
  onFailed,
}: {
  shot: Shot;
  records: TaikoRecord[];
  canSave: boolean;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (title: string) => void;
  onDiscard: () => void;
  onFailed: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const save = async (fields: RecordFields) => {
    setSaving(true);
    setError(null);
    try {
      await saveRecord({ ...fields, played_at: shot.takenAt }, shot.reading.title, shot.image);
      onSaved(shownTitle(fields));
    } catch (e) {
      setError((e as Error).message);
      onFailed(); // the connection to Google Drive may have ended
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob */}
      <img src={shot.url} alt="読み取ったスクショ" className="w-full rounded" />
      <RecordForm
        initial={{ ...shot.reading, level: null, play_minutes: shot.playMinutes }}
        knownTitle={findTitle(records, shot.reading.title)}
        knownLevel={(title, difficulty) => findLevel(records, title, difficulty)}
        saving={saving}
        canSave={canSave}
        error={error}
        onSave={save}
      >
        <button
          type="button"
          disabled={saving}
          onClick={onDiscard}
          className="rounded-md border border-neutral-300 px-4 py-1.5 disabled:opacity-50 dark:border-neutral-700"
        >
          廃棄
        </button>
        <span className="text-xs text-neutral-500">
          {formatTime(shot.takenAt)}・{Math.round(shot.image.size / 1024)}KB
        </span>
      </RecordForm>
    </div>
  );
}
