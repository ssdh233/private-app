"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimeDialog, type Suggestions } from "./anime-dialog";
import { type Anime, type Part, partKey, SOURCES, useAnime } from "./use-anime";

const SELECT_CLASS =
  "rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700 dark:bg-neutral-950";

type Sort = "aired" | "watched" | "added" | "title";
const SORTS: { value: Sort; label: string }[] = [
  { value: "aired", label: "放送時期" },
  { value: "watched", label: "最後に見た時期" },
  { value: "added", label: "追加順" },
  { value: "title", label: "名前" },
];

/** Loose matching: full/half width, case, katakana/hiragana are ignored. */
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, " ")
    .trim();

/** Distinct values, most used first. */
const byUse = (values: string[]) => {
  const count = new Map<string, number>();
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([v]) => v);
};

/** Sorts by the latest part aired; an anime with no known date goes last. */
const airedKey = (a: Anime) => {
  const keys = a.parts.map(partKey).filter((k) => k !== Infinity);
  return keys.length ? Math.max(...keys) : -1;
};

/** Header of the 放送時期 sort, e.g. "2024年春"; null = no date. */
const partLabel = (p: Part) => (p.airedYear === null ? null : `${p.airedYear}年${p.airedSeason ?? ""}`);
const NO_DATE = "放送時期なし";

/** Header for the 放送時期 sort: the latest part aired. */
const airedLabel = (a: Anime) => {
  const dated = a.parts.filter((p) => p.airedYear !== null);
  if (!dated.length) return NO_DATE;
  return partLabel(dated.reduce((x, y) => (partKey(y) > partKey(x) ? y : x)))!;
};

/** One row of the list; sorted by 放送時期, an anime is listed under every season it aired in. */
type Entry = { anime: Anime; label: string | null };

const airedEntries = (list: Anime[]): Entry[] =>
  list
    .flatMap((anime) => {
      const seen = new Map<string, number>();
      for (const p of anime.parts) {
        const label = partLabel(p);
        if (label !== null && !seen.has(label)) seen.set(label, partKey(p));
      }
      return seen.size ? [...seen].map(([label, key]) => ({ anime, label, key })) : [{ anime, label: NO_DATE, key: -1 }];
    })
    // A year without a season ties with 冬 of that year; the label keeps each header in one block.
    .sort((a, b) => b.key - a.key || a.label.localeCompare(b.label) || compare.added(a.anime, b.anime))
    .map(({ anime, label }) => ({ anime, label }));

const partText = (p: Part) =>
  [p.sub || null, p.airedYear && `${p.airedYear}${p.airedSeason ?? ""}`].filter(Boolean).join(" ");

/** Missing values always go last. */
const compare: Record<Sort, (a: Anime, b: Anime) => number> = {
  aired: (a, b) => airedKey(b) - airedKey(a) || airedLabel(a).localeCompare(airedLabel(b)),
  watched: (a, b) =>
    (b.lastWatched ? 1 : 0) - (a.lastWatched ? 1 : 0) ||
    (b.lastWatched ?? "").localeCompare(a.lastWatched ?? ""),
  added: (a, b) => b.createdAt.localeCompare(a.createdAt),
  title: (a, b) => a.title.localeCompare(b.title, "ja"),
};

export function AnimeList() {
  const { items, signedOut, loading, error, save, remove } = useAnime();
  const [editing, setEditing] = useState<Anime | "new" | null>(null);
  const [query, setQuery] = useState("");
  /** Click a tag: must have it → must not have it → no condition. */
  const [flagFilter, setFlagFilter] = useState<Record<string, "in" | "out">>({});
  const [sourceFilter, setSourceFilter] = useState("");
  const [sort, setSort] = useState<Sort>("aired");

  const suggestions = useMemo<Suggestions>(() => {
    const list = items ?? [];
    return {
      titles: byUse(list.map((a) => a.title)),
      subs: byUse(list.flatMap((a) => a.parts.map((p) => p.sub))),
      studios: byUse(list.flatMap((a) => a.parts.flatMap((p) => (p.studio ? [p.studio] : [])))),
      flags: byUse(list.flatMap((a) => a.flags)),
    };
  }, [items]);

  const shown = useMemo(() => {
    const q = normalize(query);
    return (items ?? [])
      .filter((a) => Object.entries(flagFilter).every(([f, m]) => a.flags.includes(f) === (m === "in")))
      .filter((a) => !sourceFilter || a.source === sourceFilter)
      .filter(
        (a) =>
          !q ||
          normalize(
            [a.title, ...a.parts.map(partText), ...a.parts.map((p) => p.studio ?? ""), a.source ?? "", a.comment ?? "", a.lastWatched ?? "", ...a.flags].join(" "),
          ).includes(q),
      )
      .sort((a, b) => compare[sort](a, b) || compare.added(a, b));
  }, [items, query, flagFilter, sourceFilter, sort]);
  const entries = useMemo<Entry[]>(
    () => (sort === "aired" ? airedEntries(shown) : shown.map((anime) => ({ anime, label: null }))),
    [shown, sort],
  );

  if (signedOut)
    return (
      <p className="text-sm text-neutral-500">
        <Link href="/login" className="underline underline-offset-4">
          ログイン
        </Link>
        すると使えます
      </p>
    );
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (loading || !items) return <p className="text-sm text-neutral-500">読み込み中…</p>;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="rounded-md bg-[#257de0] px-3 py-1 font-semibold text-white hover:opacity-90 dark:bg-[#338ced]"
        >
          ＋ 追加
        </button>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="検索"
          className={`${SELECT_CLASS} min-w-0 flex-1`}
        />
        <select
          aria-label="分類"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">全分類</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="並び順"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className={SELECT_CLASS}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {suggestions.flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {suggestions.flags.map((f) => {
            const mode = flagFilter[f];
            return (
              <button
                key={f}
                type="button"
                aria-pressed={mode === "in" ? true : mode === "out" ? "mixed" : false}
                title={mode === "in" ? "含む" : mode === "out" ? "含まない" : undefined}
                onClick={() => {
                  const next = { ...flagFilter };
                  if (mode === "in") next[f] = "out";
                  else if (mode === "out") delete next[f];
                  else next[f] = "in";
                  setFlagFilter(next);
                }}
                className={`rounded border px-1.5 text-xs ${
                  mode === "in"
                    ? "border-[#257de0] bg-[#257de0] text-white"
                    : mode === "out"
                    ? "border-red-500 bg-red-500 text-white line-through"
                    : "border-neutral-300 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-900"
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>
      )}

      <p className="mt-3 mb-1 font-mono text-xs text-neutral-500">
        {shown.length === items.length ? `${items.length} 件` : `${shown.length} / ${items.length} 件`}
      </p>

      {items.length === 0 ? (
        <p className="text-sm text-neutral-500">まだありません。「＋ 追加」から登録してください</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200 pb-8 dark:divide-neutral-800">
          {entries.map(({ anime: a, label }, i) => {
            const header = label !== null && (i === 0 || entries[i - 1].label !== label);
            return (
              <li key={`${a.id}-${label}`}>
                {header && (
                  <h2 className="sticky top-[49px] z-10 -mb-px border-b border-neutral-200 bg-white/90 pt-3 pb-1 text-sm font-semibold backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
                    {label}
                  </h2>
                )}
                <AnimeRow anime={a} highlight={label} onClick={() => setEditing(a)} />
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <AnimeDialog
          key={editing === "new" ? "new" : editing.id}
          anime={editing === "new" ? null : editing}
          suggestions={suggestions}
          onSave={save}
          onDelete={remove}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** Parts shown before "もっと見る". */
const PARTS_SHOWN = 3;

function AnimeRow({ anime: a, highlight, onClick }: { anime: Anime; highlight: string | null; onClick: () => void }) {
  const [open, setOpen] = useState(false);
  // Whether the clamped comment / title are cut off (measured, so short ones get no button).
  const commentRef = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    if (open) return;
    const over = (el: HTMLElement | null) =>
      !!el && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    setCut(over(commentRef.current) || over(titleRef.current));
  }, [open, a.comment, a.title]);
  const hit = (p: Part) => highlight !== null && partLabel(p) === highlight;
  // Collapsed: the first few, plus the parts of this header so they are never hidden.
  const parts = open ? a.parts : a.parts.filter((p, i) => i < PARTS_SHOWN || hit(p));
  const hidden = a.parts.length - parts.length;
  const more = hidden > 0 || (open && a.parts.length > PARTS_SHOWN) || cut;

  return (
    // The whole row opens the editor; the title button is the keyboard way in.
    <div
      onClick={onClick}
      className="flex w-full cursor-pointer items-start gap-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-900"
    >
      <div className="aspect-[2/3] w-14 shrink-0 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800">
        {a.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
        <p ref={titleRef} className={open ? "" : "truncate"}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation(); // the row would open it again
              onClick();
            }}
            className="text-left font-semibold"
          >
            {a.title}
          </button>
          {a.source && <span className="ml-1.5 text-xs text-neutral-500">{a.source}</span>}
        </p>
        {parts.length > 0 && (
          <ul className="flex flex-col text-xs text-neutral-500">
            {parts.map((p, i) => (
              <li
                key={i}
                className={`${open ? "" : "truncate"} ${hit(p) ? "font-semibold text-[#257de0]" : ""}`}
              >
                {partText(p) || "-"}
              </li>
            ))}
          </ul>
        )}
        {a.lastWatched && (
          <p className="font-mono text-xs text-neutral-600 dark:text-neutral-400">最後に見た {a.lastWatched}</p>
        )}
        {a.flags.length > 0 && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {a.flags.map((f) => (
              <span key={f} className="rounded bg-neutral-200 px-1.5 text-xs dark:bg-neutral-800">
                {f}
              </span>
            ))}
          </div>
        )}
        {a.comment && (
          <p
            ref={commentRef}
            className={`mt-0.5 text-xs whitespace-pre-line text-neutral-700 dark:text-neutral-300 ${
              open ? "" : "line-clamp-2"
            }`}
          >
            {a.comment}
          </p>
        )}
        {more && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation(); // not the row's editor
              setOpen(!open);
            }}
            className="self-start text-xs text-[#257de0] hover:underline"
          >
            {open
              ? "閉じる"
              : hidden > 0
                ? `もっと見る（他 ${hidden} 件）`
                : "もっと見る"}
          </button>
        )}
      </div>
    </div>
  );
}
