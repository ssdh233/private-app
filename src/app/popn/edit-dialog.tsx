"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ChartEdit } from "./use-edits";
import type { Song } from "./use-songs";

/** Katakana -> hiragana, so a reading can be typed either way. */
const toHiragana = (text: string) =>
  text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/**
 * Modal editor for one chart: real BPM override, tags and the genre's reading.
 * Render with a key per chart.
 */
export function EditDialog({
  song,
  allTags,
  onSave,
  onClose,
}: {
  song: Song;
  /** Existing tags, most used first (suggestions). */
  allTags: string[];
  onSave: (chartId: string, edit: ChartEdit) => Promise<string | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [bpm, setBpm] = useState(
    song.bpmUnknown ? "???" : song.bpmEdited ? String(song.realBpm) : "",
  );
  const [reading, setReading] = useState(song.readingEdited ? song.reading : "");
  const [tags, setTags] = useState(song.tags);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const addTag = (raw: string) => {
    const t = raw.trim();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput("");
  };

  // "???" (half- or full-width) = the BPM cannot be measured.
  const bpmText = bpm.normalize("NFKC").trim();
  const bpmUnknown = bpmText === "???";
  const bpmValue = bpmText === "" || bpmUnknown ? null : Number(bpmText);
  const bpmInvalid = bpmValue !== null && !(Number.isInteger(bpmValue) && bpmValue > 0);

  const save = async () => {
    // A tag typed but not yet confirmed with Enter is still saved.
    const pending = tagInput.trim();
    const nextTags = pending && !tags.includes(pending) ? [...tags, pending] : tags;
    setSaving(true);
    // Empty, or the same as the auto reading = no correction.
    const r = toHiragana(reading.normalize("NFKC").trim());
    const nextReading = r === "" || r === song.autoReading ? null : r;
    const err = await onSave(song.chartId, {
      realBpm: bpmValue,
      bpmUnknown,
      tags: nextTags,
      reading: nextReading,
    });
    setSaving(false);
    if (err) setError(err);
    else onClose();
  };

  const suggestions = allTags.filter((t) => !tags.includes(t));

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // Click on the backdrop closes.
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg border border-neutral-300 bg-white p-0 text-neutral-900 backdrop:bg-black/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!bpmInvalid && !saving) save();
        }}
      >
        <div>
          <p className="truncate font-semibold">{song.genre || song.title}</p>
          {song.genre && <p className="truncate text-xs text-neutral-500">{song.title}</p>}
          <p className="mt-1 font-mono text-xs text-neutral-500">
            Lv{song.level} {song.difficulty} / BPM {song.bpm}
          </p>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          <span>Real BPM</span>
          <input
            inputMode="text"
            value={bpm}
            onChange={(e) => setBpm(e.target.value)}
            placeholder={String(song.autoRealBpm)}
            className="rounded-md border border-neutral-300 bg-transparent px-2 py-1 font-mono dark:border-neutral-700"
          />
          <span className={`text-xs ${bpmInvalid ? "text-red-600" : "text-neutral-500"}`}>
            {bpmInvalid
              ? "正の整数か ??? を入力してください"
              : `空欄なら自動計算の値（${song.autoRealBpm}）を使います。測れない曲は ???`}
          </span>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>ジャンル名の読み方</span>
          <input
            value={reading}
            onChange={(e) => setReading(e.target.value)}
            placeholder={song.autoReading}
            className="rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700"
          />
          <span className="text-xs text-neutral-500">
            並び順（あいうえお順）に使います。空欄なら自動の読み方。同じジャンルの全譜面に適用
          </span>
        </label>

        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor={`${listId}-input`}>タグ</label>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <li
                  key={t}
                  className="flex items-center gap-1 rounded bg-neutral-200 py-0.5 pr-1 pl-2 text-xs dark:bg-neutral-800"
                >
                  {t}
                  <button
                    type="button"
                    aria-label={`タグ「${t}」を外す`}
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                    className="rounded px-1 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            id={`${listId}-input`}
            list={listId}
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds the tag instead of submitting (unless the input is empty).
              if (e.key === "Enter" && !e.nativeEvent.isComposing && tagInput.trim()) {
                e.preventDefault();
                addTag(tagInput);
              }
            }}
            placeholder="タグを入力して Enter"
            className="rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700"
          />
          <datalist id={listId}>
            {suggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {suggestions.slice(0, 12).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => addTag(t)}
                  className="rounded border border-dashed border-neutral-400 px-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-400 dark:hover:bg-neutral-900"
                >
                  + {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="text-sm text-red-600">保存に失敗しました: {error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            キャンセル
          </button>
          <button
            type="submit"
            disabled={bpmInvalid || saving}
            className="rounded-md bg-[#257de0] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40 dark:bg-[#338ced]"
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * Edit-dialog state for a page: `open(song)` shows the editor, `dialog` is the element to render.
 * The chart is looked up in songs, so the dialog reflects saved edits.
 */
export function useEditor(
  songs: Song[],
  allTags: string[],
  onSave: (chartId: string, edit: ChartEdit) => Promise<string | null>,
) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = editingId ? songs.find((s) => s.chartId === editingId) : undefined;
  const open = useCallback((song: Song) => setEditingId(song.chartId), []);
  const dialog = editing ? (
    <EditDialog
      key={editing.chartId}
      song={editing}
      allTags={allTags}
      onSave={onSave}
      onClose={() => setEditingId(null)}
    />
  ) : null;
  return { open, dialog };
}
