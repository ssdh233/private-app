"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { GENRES } from "./genres";
import type { NumberKey } from "./recognize";
import { type Reading, readScreenshot } from "./read-screenshot";
import { formatTime, SignInPrompt } from "./taiko-nav";
import { DIFFICULTIES, saveRecord, useDrive } from "./use-taiko";

type Shot = { image: Blob; url: string; reading: Reading; takenAt: string };
type State =
  | { step: "empty"; error?: string; savedTitle?: string }
  | { step: "reading" }
  | { step: "review"; shot: Shot };

/** Pick or paste one screenshot, check what was read, then save or discard it. */
export function TaikoAdd() {
  const { signedOut, connected, error: driveError, connect, check } = useDrive();
  const [state, setState] = useState<State>({ step: "empty" });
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
            shot: { ...shot, url: URL.createObjectURL(shot.image), takenAt: new Date(file.lastModified).toISOString() },
          }
        : { step: "empty", error: "リザルト画面が見つかりません" };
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
          canSave={!!connected}
          saving={saving}
          setSaving={setSaving}
          onSaved={(savedTitle) => setState({ step: "empty", savedTitle })}
          onDiscard={() => setState({ step: "empty" })}
          onFailed={check}
        />
      )}
    </>
  );
}

const NUMBERS: { key: NumberKey; label: string }[] = [
  { key: "score", label: "スコア" },
  { key: "ryou", label: "良" },
  { key: "ka", label: "可" },
  { key: "fuka", label: "不可" },
  { key: "combo", label: "最大コンボ" },
  { key: "renda", label: "連打" },
];

const FIELD = "w-full rounded-md border bg-transparent px-2 py-1 dark:bg-neutral-950";
/** Red = could not be read, or still to be typed in. */
const border = (missing: boolean) => (missing ? "border-red-600" : "border-neutral-300 dark:border-neutral-700");

function Review({
  shot,
  canSave,
  saving,
  setSaving,
  onSaved,
  onDiscard,
  onFailed,
}: {
  shot: Shot;
  canSave: boolean;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (title: string) => void;
  onDiscard: () => void;
  onFailed: () => void;
}) {
  const r = shot.reading;
  const [title, setTitle] = useState(r.title);
  const [difficulty, setDifficulty] = useState(r.difficulty ?? "");
  const [genre, setGenre] = useState(r.genre ?? "");
  const [level, setLevel] = useState("");
  const [shinuchi, setShinuchi] = useState(r.shinuchi);
  const [numbers, setNumbers] = useState(
    () => Object.fromEntries(NUMBERS.map(({ key }) => [key, r[key]?.toString() ?? ""])) as Record<NumberKey, string>,
  );
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const value = (key: NumberKey) => (numbers[key] === "" ? null : Number(numbers[key]));
    setSaving(true);
    setError(null);
    try {
      await saveRecord(
        {
          title: title.trim(),
          genre: genre || null,
          difficulty: difficulty || null,
          level: level ? Number(level) : null,
          score: Number(numbers.score),
          ryou: value("ryou"),
          ka: value("ka"),
          fuka: value("fuka"),
          combo: value("combo"),
          renda: value("renda"),
          shinuchi,
          played_at: shot.takenAt,
        },
        shot.image,
      );
      onSaved(title.trim());
    } catch (e) {
      setError((e as Error).message);
      onFailed(); // the connection to Google Drive may have ended
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob */}
      <img src={shot.url} alt="読み取ったスクショ" className="w-full rounded" />

      <fieldset disabled={saving} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="col-span-full">
          <span className="text-neutral-500">曲</span>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`${FIELD} ${border(!title.trim())}`}
          />
        </label>
        {NUMBERS.map(({ key, label }) => (
          <label key={key}>
            <span className="text-neutral-500">{label}</span>
            <input
              inputMode="numeric"
              pattern="[0-9]{1,8}"
              title="半角の数字"
              required={key === "score"}
              value={numbers[key]}
              onChange={(e) => setNumbers({ ...numbers, [key]: e.target.value })}
              className={`${FIELD} ${border(!numbers[key])}`}
            />
          </label>
        ))}
        <label>
          <span className="text-neutral-500">難易度</span>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className={`${FIELD} ${border(!difficulty)}`}
          >
            <option value="">不明</option>
            {DIFFICULTIES.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="text-neutral-500">★の数</span>
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${FIELD} ${border(!level)}`}>
            <option value="">未入力</option>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i + 1}>
                ★{i + 1}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="text-neutral-500">ジャンル</span>
          <select value={genre} onChange={(e) => setGenre(e.target.value)} className={`${FIELD} ${border(!genre)}`}>
            <option value="">不明</option>
            {GENRES.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 self-end py-1">
          <input type="checkbox" checked={shinuchi} onChange={(e) => setShinuchi(e.target.checked)} />
          真打
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || !canSave}
          className="rounded-md bg-[#257de0] px-4 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#338ced]"
        >
          {saving ? "保存中…" : "保存"}
        </button>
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
      </div>
      {error && <p className="text-red-600">保存できませんでした: {error}</p>}
    </form>
  );
}
