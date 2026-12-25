"use client";

import { useCallback, useEffect, useState } from "react";
import { type Reading, readScreenshot } from "./read-screenshot";

type Entry = {
  id: string;
  name: string;
  originalSize: number;
  /** The game screen cut out and shrunk. */
  image?: { url: string; size: number };
  reading?: Reading;
  error?: string;
};

const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString()}KB`;

/** Trial page: pick or paste screenshots of result screens and see what is read from them. Nothing is saved or sent. */
export function TaikoReader() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const busy = entries.some((e) => !e.reading && !e.error);

  const read = useCallback(async (files: File[]) => {
    const added = files.map((file) => ({ file, id: crypto.randomUUID() }));
    setEntries((prev) => [...added.map(({ file, id }) => ({ id, name: file.name, originalSize: file.size })), ...prev]);
    const patch = (id: string, p: Partial<Entry>) =>
      setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...p } : e)));

    for (const { file, id } of added) {
      try {
        const shot = await readScreenshot(file);
        if (!shot) throw new Error("リザルト画面が見つかりません");
        patch(id, { image: { url: URL.createObjectURL(shot.image), size: shot.image.size }, reading: shot.reading });
      } catch (e) {
        patch(id, { error: e instanceof Error ? e.message : String(e) });
      }
    }
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      read(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [read]);

  return (
    <>
      <label
        className="inline-block cursor-pointer rounded-md bg-[#257de0] px-3 py-1 text-sm font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 hover:opacity-90 dark:bg-[#338ced]"
      >
        スクショを選ぶ
        <input
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = ""; // the same file can be picked again
            if (files.length) read(files);
          }}
        />
      </label>
      <span className="ml-3 text-sm text-neutral-500">{busy ? "読み取り中…" : "または Ctrl+V で貼り付け"}</span>
      <p className="mt-2 text-xs text-neutral-500">お試し版：読み取るだけで、まだ保存されません</p>

      <ul className="mt-4 flex flex-col gap-4">
        {entries.map((e) => (
          <li
            key={e.id}
            className="flex flex-col gap-3 rounded-md border border-neutral-200 p-3 sm:flex-row dark:border-neutral-800"
          >
            {e.image && (
              <a href={e.image.url} target="_blank" rel="noreferrer" className="shrink-0 sm:w-72">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob */}
                <img src={e.image.url} alt={e.name} className="w-full rounded" />
              </a>
            )}
            <div className="min-w-0 flex-1 text-sm">
              {e.error ? (
                <p className="text-red-600">{e.error}</p>
              ) : e.reading ? (
                <ReadingTable reading={e.reading} />
              ) : (
                <p className="text-neutral-500">読み取り中…</p>
              )}
              <p className="mt-2 truncate text-xs text-neutral-500">
                {e.name}・{kb(e.originalSize)}
                {e.image && ` → ${kb(e.image.size)}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ReadingTable({ reading: r }: { reading: Reading }) {
  const rows: [string, string | null][] = [
    ["曲", r.title || null],
    ["難易度", r.difficulty],
    ["スコア", r.score?.toLocaleString() ?? null],
    ["良", r.ryou?.toLocaleString() ?? null],
    ["可", r.ka?.toLocaleString() ?? null],
    ["不可", r.fuka?.toLocaleString() ?? null],
    ["最大コンボ", r.combo?.toLocaleString() ?? null],
    ["連打", r.renda?.toLocaleString() ?? null],
    ["真打", r.shinuchi ? "はい" : "いいえ"],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-neutral-500">{label}</dt>
          <dd className={value === null ? "text-red-600" : "font-semibold"}>{value ?? "読み取れず"}</dd>
        </div>
      ))}
    </dl>
  );
}
