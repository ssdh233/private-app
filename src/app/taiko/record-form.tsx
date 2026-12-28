"use client";

import { type ReactNode, useId, useState } from "react";
import { GENRES } from "./genres";
import { titleKey } from "./group";
import type { NumberKey } from "./recognize";
import { songBpm, songLevel, songVersions } from "./songs";
import { TitleInput } from "./title-input";
import { DIFFICULTIES, type RecordInput } from "./use-taiko";

export type RecordFields = Omit<RecordInput, "played_at">;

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

/** The values of a result, to check before saving or to correct later. */
export function RecordForm({
  initial,
  knownTitle = null,
  knownLevel,
  saving,
  canSave = true,
  error,
  onSave,
  children,
}: {
  initial: Omit<RecordFields, "score"> & { score: number | null };
  /** Used instead of the initial title as long as none has been typed. */
  knownTitle?: string | null;
  /** The ★ to fill in for a chart as long as none has been chosen; without one, that of the song data. */
  knownLevel?: (title: string, difficulty: string) => number | null;
  saving: boolean;
  canSave?: boolean;
  error: string | null;
  onSave: (fields: RecordFields) => void;
  /** Next to the save button. */
  children?: ReactNode;
}) {
  const titleId = useId();
  /** undefined = not typed here. */
  const [typedTitle, setTypedTitle] = useState<string>();
  const title = typedTitle ?? knownTitle ?? initial.title;
  const [genre, setGenre] = useState(initial.genre ?? "");
  const [difficulty, setDifficulty] = useState(initial.difficulty ?? "");
  const [shinuchi, setShinuchi] = useState(initial.shinuchi);
  const [cleared, setCleared] = useState(initial.cleared === null ? "" : initial.cleared ? "yes" : "no");
  const [numbers, setNumbers] = useState(
    () => Object.fromEntries(NUMBERS.map(({ key }) => [key, initial[key]?.toString() ?? ""])) as Record<NumberKey, string>,
  );
  /** undefined = not chosen here. */
  const [chosenLevel, setChosenLevel] = useState<string | undefined>(initial.level?.toString());
  const level = chosenLevel ?? (knownLevel?.(title, difficulty) ?? songLevel(title, difficulty))?.toString() ?? "";
  const bpm = songBpm(title);
  const versions = songVersions(title);

  const submit = () => {
    const value = (key: NumberKey) => (numbers[key] === "" ? null : Number(numbers[key]));
    onSave({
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
      cleared: cleared ? cleared === "yes" : null,
    });
  };

  return (
    <form
      className="flex flex-col gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset disabled={saving} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="col-span-full">
          <label htmlFor={titleId} className="text-neutral-500">
            曲
          </label>
          <TitleInput
            id={titleId}
            value={title}
            onChange={setTypedTitle}
            className={`${FIELD} ${border(!title.trim())}`}
          />
          {knownTitle !== null && title === knownTitle && knownTitle !== initial.title && (
            <span className="text-xs text-neutral-500">「{initial.title}」と読み取り、前に保存した曲名に直しました</span>
          )}
          {bpm && <span className="block text-xs text-neutral-500">BPM {bpm}</span>}
        </div>
        {versions.length > 0 && (
          <div className="col-span-full" role="group" aria-label="同じ曲名の曲">
            <span className="text-neutral-500">同じ曲名の曲があります</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {versions.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={titleKey(v) === titleKey(title)}
                  onClick={() => setTypedTitle(v)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    titleKey(v) === titleKey(title)
                      ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                      : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        )}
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
          <select
            name="level"
            value={level}
            onChange={(e) => setChosenLevel(e.target.value)}
            className={`${FIELD} ${border(!level)}`}
          >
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
        <label>
          <span className="text-neutral-500">クリア</span>
          <select value={cleared} onChange={(e) => setCleared(e.target.value)} className={`${FIELD} ${border(!cleared)}`}>
            <option value="">不明</option>
            <option value="yes">クリア</option>
            <option value="no">未クリア</option>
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
        {children}
      </div>
      {error && <p className="text-red-600">保存できませんでした: {error}</p>}
    </form>
  );
}
