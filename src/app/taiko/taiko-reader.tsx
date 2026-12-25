"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/lib/use-session";
import { type Reading, readResult, shrink, type TaikoResult } from "./read-result";

type Entry = {
  id: string;
  name: string;
  originalSize: number;
  /** The shrunk image. */
  image?: { url: string; size: number };
  reading?: Reading;
  error?: string;
};

const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString()}KB`;

/** Trial page: pick photos of result screens and see what is read from them. Nothing is saved. */
export function TaikoReader() {
  const session = useSession();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);

  if (session === undefined) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (session === null)
    return (
      <p className="text-sm text-neutral-500">
        <Link href="/login" className="underline underline-offset-4">
          ログイン
        </Link>
        すると使えます
      </p>
    );

  const read = async (files: File[]) => {
    const added = files.map((file) => ({ file, id: crypto.randomUUID() }));
    setEntries((prev) => [...added.map(({ file, id }) => ({ id, name: file.name, originalSize: file.size })), ...prev]);
    const patch = (id: string, p: Partial<Entry>) =>
      setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...p } : e)));

    setBusy(true);
    for (const { file, id } of added) {
      try {
        const blob = await shrink(file);
        patch(id, { image: { url: URL.createObjectURL(blob), size: blob.size } });
        patch(id, { reading: await readResult(blob) });
      } catch (e) {
        patch(id, { error: (e as Error).message });
      }
    }
    setBusy(false);
  };

  return (
    <>
      <label
        className={`inline-block rounded-md bg-[#257de0] px-3 py-1 text-sm font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 dark:bg-[#338ced] ${
          busy ? "opacity-50" : "cursor-pointer hover:opacity-90"
        }`}
      >
        {busy ? "読み取り中…" : "リザルト画像を選ぶ"}
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = ""; // the same photo can be picked again
            if (files.length) read(files);
          }}
        />
      </label>
      <p className="mt-2 text-xs text-neutral-500">お試し版：読み取るだけで、まだ保存されません</p>

      <ul className="mt-4 flex flex-col gap-4">
        {entries.map((e) => (
          <li
            key={e.id}
            className="flex flex-col gap-3 rounded-md border border-neutral-200 p-3 sm:flex-row dark:border-neutral-800"
          >
            {e.image && (
              <a href={e.image.url} target="_blank" rel="noreferrer" className="shrink-0 sm:w-64">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob */}
                <img src={e.image.url} alt={e.name} className="max-h-72 w-full rounded object-contain" />
              </a>
            )}
            <div className="min-w-0 flex-1 text-sm">
              {e.error ? (
                <p className="text-red-600">{e.error}</p>
              ) : !e.reading ? (
                <p className="text-neutral-500">読み取り中…</p>
              ) : e.reading.result.isResult ? (
                <ResultTable result={e.reading.result} />
              ) : (
                <p className="text-red-600">リザルト画面ではないようです</p>
              )}
              <p className="mt-2 text-xs text-neutral-500">
                {kb(e.originalSize)}
                {e.image && ` → ${kb(e.image.size)}`}
                {e.reading && `・トークン 入力${e.reading.usage.input} / 出力${e.reading.usage.output}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ResultTable({ result: r }: { result: TaikoResult }) {
  const rows: [string, string | null][] = [
    ["曲", r.title],
    ["難易度", r.difficulty],
    ["スコア", r.score?.toLocaleString() ?? null],
    ["可", r.ka?.toLocaleString() ?? null],
    ["不可", r.fuka?.toLocaleString() ?? null],
    // Almost always played with 真打, so that is assumed when the screen does not tell.
    ["真打", r.shinuchi === null ? "はい（画面では判断できず）" : r.shinuchi ? "はい" : "いいえ"],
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
