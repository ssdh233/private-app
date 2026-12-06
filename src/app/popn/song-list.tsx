"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useMarks } from "./use-marks";
import { EditDialog } from "./edit-dialog";
import { SongRow } from "./song-row";
import type { ChartEdit } from "./use-edits";
import { type Song, useSongs } from "./use-songs";
import { type PopnFilter, usePopnSettings } from "./use-popn-settings";

const DIFFICULTIES: Song["difficulty"][] = ["EX", "H", "N", "E"];

const SELECT_CLASS =
  "rounded-md border border-neutral-300 bg-transparent px-2 py-1 font-mono dark:border-neutral-700 dark:bg-neutral-950";

/** Loose matching: full/half width, case, katakana/hiragana are ignored. */
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, " ")
    .trim();

/** Rows rendered per step; more are added as you scroll down. */
const PAGE = 200;

export function SongList() {
  const { songs, error: loadError, allTags, saveEdit, editError } = useSongs();

  const settings = usePopnSettings();

  if (loadError) return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {loadError}</p>;
  if (!songs || !settings.ready) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  return (
    <>
      {settings.error && (
        <p className="mb-2 text-sm text-red-600">フィルタ設定の保存/読み込みに失敗しました: {settings.error}</p>
      )}
      {editError && (
        <p className="mb-2 text-sm text-red-600">編集内容の読み込みに失敗しました: {editError}</p>
      )}
      <SongListView
        songs={songs}
        allTags={allTags}
        saveEdit={saveEdit}
        initialFilter={settings.initial}
        onFilterChange={settings.save}
      />
    </>
  );
}

function SongListView({
  songs,
  allTags,
  saveEdit,
  initialFilter,
  onFilterChange,
}: {
  songs: Song[];
  allTags: string[];
  saveEdit: (chartId: string, edit: ChartEdit) => Promise<string | null>;
  initialFilter: PopnFilter;
  onFilterChange: (filter: PopnFilter) => void;
}) {
  const levels = useMemo(
    () => [...new Set(songs.map((s) => s.level))].sort((a, b) => b - a),
    [songs],
  );
  // null = all.
  const [level, setLevel] = useState<number | null>(initialFilter.level);
  const [difficulty, setDifficulty] = useState<Song["difficulty"] | null>(
    initialFilter.difficulty,
  );
  const [markedOnly, setMarkedOnly] = useState(initialFilter.markedOnly);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);

  // Precomputed "genre title tags" search text per song.
  const searchText = useMemo(
    () =>
      new Map(
        songs.map((s) => [s.chartId, normalize(`${s.genre} ${s.title} ${s.tags.join(" ")}`)]),
      ),
    [songs],
  );
  const { signedIn, marked, toggle: toggleMark, error } = useMarks();
  const [limit, setLimit] = useState(PAGE);
  // Chart being edited; looked up in songs so it reflects saved edits.
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = editingId ? songs.find((s) => s.chartId === editingId) : undefined;

  // With "marked only", charts unmarked here stay listed (shown unmarked) so a
  // misclick can be undone right away. Cleared when the display filter changes.
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const toggleListed = (chartId: string) => {
    if (markedOnly && marked.has(chartId)) setKept((prev) => new Set(prev).add(chartId));
    toggleMark(chartId);
  };

  const filtered = useMemo(() => {
    // Every space-separated word must appear in genre or title.
    const words = normalize(deferredQuery).split(" ").filter(Boolean);
    return songs.filter(
      (s) =>
        words.every((w) => searchText.get(s.chartId)!.includes(w)) &&
        (level === null || s.level === level) &&
        (difficulty === null || s.difficulty === difficulty) &&
        (!markedOnly || marked.has(s.chartId) || kept.has(s.chartId)),
    );
  }, [songs, searchText, deferredQuery, level, difficulty, markedOnly, marked, kept]);

  const visible = filtered.slice(0, limit);

  // Render more rows when the sentinel below the list scrolls into view.
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setLimit((n) => n + PAGE);
      },
      { root: scroller.current, rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const resetScroll = () => {
    setLimit(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  };

  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          resetScroll();
        }}
        placeholder="ジャンル名・曲名・タグで検索"
        aria-label="ジャンル名・曲名・タグで検索"
        className="mb-3 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base dark:border-neutral-700"
      />
      <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <span>レベル</span>
          <select
            value={level ?? ""}
            onChange={(e) => {
              const next = e.target.value === "" ? null : Number(e.target.value);
              setLevel(next);
              onFilterChange({ level: next, difficulty, markedOnly });
              resetScroll();
            }}
            className={SELECT_CLASS}
          >
            <option value="">ALL</option>
            {levels.map((lv) => (
              <option key={lv} value={lv}>
                {lv}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span>難易度</span>
          <select
            value={difficulty ?? ""}
            onChange={(e) => {
              const next = (e.target.value || null) as Song["difficulty"] | null;
              setDifficulty(next);
              onFilterChange({ level, difficulty: next, markedOnly });
              resetScroll();
            }}
            className={SELECT_CLASS}
          >
            <option value="">ALL</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span>表示</span>
          <select
            value={markedOnly ? "marked" : "all"}
            disabled={!signedIn}
            onChange={(e) => {
              const next = e.target.value === "marked";
              setMarkedOnly(next);
              setKept(new Set());
              onFilterChange({ level, difficulty, markedOnly: next });
              resetScroll();
            }}
            className={`${SELECT_CLASS} disabled:opacity-50`}
          >
            <option value="all">すべて</option>
            <option value="marked">マークのみ</option>
          </select>
        </label>
      </div>

      {signedIn === false && (
        <p className="mb-2 text-sm text-neutral-500">
          <Link href="/login" className="underline underline-offset-4">
            ログイン
          </Link>
          するとマークを保存できます
        </p>
      )}
      {error && <p className="mb-2 text-sm text-red-600">保存に失敗しました: {error}</p>}

      <p className="mb-2 text-sm text-neutral-500">{filtered.length} 曲</p>

      {/* The only scrolling area: the controls above stay in place. */}
      <div
        ref={scroller}
        className="-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        <ul className="flex flex-col gap-1">
          {visible.map((s) => (
            <SongRow
              key={s.chartId}
              song={s}
              marked={marked.has(s.chartId)}
              canMark={!!signedIn}
              onToggle={toggleListed}
              onEdit={signedIn ? (song) => setEditingId(song.chartId) : undefined}
            />
          ))}
        </ul>
        <div ref={sentinel} aria-hidden="true" />
      </div>

      {editing && (
        <EditDialog
          key={editing.chartId}
          song={editing}
          allTags={allTags}
          onSave={saveEdit}
          onClose={() => setEditingId(null)}
        />
      )}
    </>
  );
}
