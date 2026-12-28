"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useSession } from "@/lib/use-session";
import { formatTime } from "./format-time";
import { type Reading, readScreenshot } from "./read-screenshot";
import { type RecordFields, RecordForm } from "./record-form";
import { findLevel, findTitle, saveRecord, type TaikoRecord, useDrive, useRecords } from "./use-taiko";

/** The 選曲 screen does not tell when its 自己ベスト was played: they all get this day. */
const BEST_PLAYED_AT = "2026-01-01T00:00:00+09:00";

type Shot = { image: Blob; url: string; reading: Reading; takenAt: string };
type State =
  | { step: "closed" }
  | { step: "reading" }
  | { step: "failed"; error: string }
  | { step: "review"; shot: Shot };

const AddContext = createContext<(file: File) => void>(() => {});

/** Around every page of /taiko: a pasted screenshot opens a popup, to check what was read, then save or discard it. */
export function TaikoAdd({ children }: { children: ReactNode }) {
  // Here and not in the popup: coming back from Google must be noticed without one.
  const drive = useDrive();
  const { signedOut } = drive;
  const [state, setState] = useState<State>({ step: "closed" });
  /** While saving, another screenshot must not replace this one. */
  const [saving, setSaving] = useState(false);
  const latest = useRef(0);

  const read = useCallback(async (file: File) => {
    const turn = ++latest.current;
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
            },
          }
        : { step: "failed", error: "リザルト画面も、自己ベストのある選曲画面も見つかりません" };
    } catch (e) {
      next = { step: "failed", error: e instanceof Error ? e.message : String(e) };
    }
    if (turn === latest.current) setState(next);
    else if (next.step === "review") URL.revokeObjectURL(next.shot.url);
  }, []);

  const close = () => {
    latest.current++; // what is still being read is not wanted any more
    setState({ step: "closed" });
  };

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

  return (
    <AddContext value={read}>
      {children}
      {state.step !== "closed" && !signedOut && (
        <AddDialog state={state} drive={drive} saving={saving} setSaving={setSaving} onClose={close} />
      )}
    </AddContext>
  );
}

/** Picks a screenshot from the files, for where nothing can be pasted. Not shown while signed out. */
export function AddButton() {
  const session = useSession();
  const read = useContext(AddContext);
  if (!session) return null;
  return (
    <label
      title="スクショを選ぶ（Ctrl+V で貼り付けても追加できます）"
      className="relative shrink-0 cursor-pointer rounded-full border border-[#257de0] bg-[#257de0] px-2.5 py-0.5 text-xs font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 hover:opacity-90 dark:border-[#338ced] dark:bg-[#338ced]"
    >
      追加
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
  );
}

function AddDialog({
  state,
  drive: { connected, error: driveError, connect, check },
  saving,
  setSaving,
  onClose,
}: {
  state: Exclude<State, { step: "closed" }>;
  drive: ReturnType<typeof useDrive>;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { records } = useRecords();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="記録を追加"
      onClose={onClose}
      onCancel={(e) => saving && e.preventDefault()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100%-2rem))] rounded-lg border border-neutral-300 bg-white p-4 text-neutral-900 backdrop:bg-black/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <div className="mb-4 flex items-center justify-between">
        <p className="font-semibold">記録を追加</p>
        {/* A click outside does not close it: what was corrected would be lost. */}
        <button
          type="button"
          aria-label="閉じる"
          disabled={saving}
          onClick={() => dialog.current?.close()}
          className="-m-1 rounded px-2 py-0.5 text-lg leading-none text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          ×
        </button>
      </div>

      {connected === false && (
        <div className="mb-4 rounded-md border border-neutral-300 p-3 text-sm dark:border-neutral-700">
          <p>
            保存するには Google Drive との連携が必要です（最初の1回だけ）。連携したあと、スクショをもう一度追加してください
          </p>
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

      {state.step === "reading" && <p className="text-sm text-neutral-500">読み取り中…</p>}
      {state.step === "failed" && <p className="text-sm text-red-600">{state.error}</p>}
      {state.step === "review" && (
        <Review
          key={state.shot.url}
          shot={state.shot}
          records={records ?? []}
          canSave={!!connected}
          saving={saving}
          setSaving={setSaving}
          onSaved={() => dialog.current?.close()}
          onDiscard={() => dialog.current?.close()}
          onFailed={check}
        />
      )}
    </dialog>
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
  onSaved: () => void;
  onDiscard: () => void;
  onFailed: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const save = async (fields: RecordFields) => {
    setSaving(true);
    setError(null);
    try {
      await saveRecord({ ...fields, played_at: shot.takenAt }, shot.reading.title, shot.image);
      onSaved();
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
        initial={{ ...shot.reading, level: null }}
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
