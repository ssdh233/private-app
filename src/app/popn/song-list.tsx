"use client";

import Link from "next/link";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMarks } from "./use-marks";
import { useEditor } from "./edit-dialog";
import { SongRow } from "./song-row";
import type { ChartEdit } from "./use-edits";
import { type Song, useSongs } from "./use-songs";
import { type PopnFilter, type PopnProgress, usePopnSettings } from "./use-popn-settings";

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
  const { songs, error: loadError, allTags, saveEdit, toggleTag, tagError, editError } =
    useSongs();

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
      {tagError && (
        <p className="mb-2 text-sm text-red-600">タグの保存に失敗しました: {tagError}</p>
      )}
      <SongListView
        songs={songs}
        allTags={allTags}
        saveEdit={saveEdit}
        toggleTag={toggleTag}
        initialFilter={settings.initial}
        onFilterChange={settings.save}
        initialProgress={settings.initialProgress}
        onProgressChange={settings.saveProgress}
      />
    </>
  );
}

function SongListView({
  songs,
  allTags,
  saveEdit,
  toggleTag,
  initialFilter,
  onFilterChange,
  initialProgress,
  onProgressChange,
}: {
  songs: Song[];
  allTags: string[];
  saveEdit: (chartId: string, edit: ChartEdit) => Promise<string | null>;
  toggleTag: (chartId: string, tag: string) => void;
  initialFilter: PopnFilter;
  onFilterChange: (filter: PopnFilter) => void;
  initialProgress: PopnProgress;
  onProgressChange: (progress: PopnProgress) => void;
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
  // Exact tag; null = all. Not saved with the other filters.
  const [tag, setTag] = useState<string | null>(null);
  const tagOptions = useMemo(
    () => [...allTags].sort(new Intl.Collator("ja", { numeric: true }).compare),
    [allTags],
  );
  // With / without a memo; null = all. Not saved with the other filters.
  const [hasMemo, setHasMemo] = useState<boolean | null>(null);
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
  const editor = useEditor(songs, allTags, saveEdit);

  // With "marked only", charts unmarked here stay listed (shown unmarked) so a
  // misclick can be undone right away. Cleared when the display filter changes.
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  // "---ここまで---" divider, per level: the chart just above it (missing = at the top).
  // Marking a chart below the divider moves the divider to just below that chart.
  const [progress, setProgress] = useState(initialProgress);
  const order = useMemo(() => new Map(songs.map((s, i) => [s.chartId, i])), [songs]);
  const dividerAfter = level === null ? undefined : progress[level];
  // Position of the divider in the full song order (-1 = top).
  const dividerPos = dividerAfter === undefined ? -1 : (order.get(dividerAfter) ?? -1);
  const updateProgress = (lv: number, chartId: string | null) => {
    const next = { ...progress };
    if (chartId === null) delete next[lv];
    else next[lv] = chartId;
    setProgress(next);
    onProgressChange(next);
  };

  const toggleListed = (chartId: string) => {
    const wasMarked = marked.has(chartId);
    if (markedOnly && wasMarked) setKept((prev) => new Set(prev).add(chartId));
    if (!wasMarked && level !== null && order.get(chartId)! > dividerPos)
      updateProgress(level, chartId);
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
        (tag === null || s.tags.includes(tag)) &&
        (hasMemo === null || (s.memo !== "") === hasMemo) &&
        (!markedOnly || marked.has(s.chartId) || kept.has(s.chartId)),
    );
  }, [songs, searchText, deferredQuery, level, difficulty, tag, hasMemo, markedOnly, marked, kept]);

  const visible = filtered.slice(0, limit);
  // Index in filtered where the divider goes (charts above it are "done").
  const dividerIndex =
    level === null ? null : filtered.filter((s) => order.get(s.chartId)! <= dividerPos).length;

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

  // "ここまでへ": render rows down to the divider, then scroll it into view.
  const dividerEl = useRef<HTMLLIElement>(null);
  const jumpToDivider = () => {
    if (dividerIndex === null) return;
    flushSync(() => setLimit((n) => Math.max(n, dividerIndex + PAGE)));
    dividerEl.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const resetScroll = () => {
    setLimit(PAGE);
    scroller.current?.scrollTo({ top: 0 });
  };

  const divider =
    level !== null && dividerIndex !== null ? (
      <li ref={dividerEl} className="flex items-center gap-2 py-1 text-xs text-neutral-500">
        <span className="h-px flex-1 bg-neutral-400 dark:bg-neutral-600" aria-hidden="true" />
        <span className="font-semibold">ここまで</span>
        <span className="font-mono tabular-nums">
          {dividerIndex}/{filtered.length}
          {filtered.length > 0 && `（${Math.round((dividerIndex / filtered.length) * 100)}%）`}
        </span>
        <button
          type="button"
          disabled={dividerAfter === undefined}
          onClick={() => {
            if (confirm(`Lv${level} の「ここまで」を先頭に戻しますか？`)) updateProgress(level, null);
          }}
          className="rounded border border-neutral-300 px-1.5 py-0.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900"
        >
          リセット
        </button>
        <span className="h-px flex-1 bg-neutral-400 dark:bg-neutral-600" aria-hidden="true" />
      </li>
    ) : null;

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
          <span>タグ</span>
          <select
            value={tag ?? ""}
            disabled={tagOptions.length === 0}
            onChange={(e) => {
              setTag(e.target.value || null);
              resetScroll();
            }}
            className={`${SELECT_CLASS} disabled:opacity-50`}
          >
            <option value="">ALL</option>
            {tagOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span>メモ</span>
          <select
            value={hasMemo === null ? "" : hasMemo ? "with" : "without"}
            disabled={!signedIn}
            onChange={(e) => {
              setHasMemo(e.target.value === "" ? null : e.target.value === "with");
              resetScroll();
            }}
            className={`${SELECT_CLASS} disabled:opacity-50`}
          >
            <option value="">ALL</option>
            <option value="with">あり</option>
            <option value="without">なし</option>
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

      <div className="mb-2 flex items-center gap-3 text-sm text-neutral-500">
        <p>{filtered.length} 曲</p>
        {dividerIndex !== null && (
          <button
            type="button"
            onClick={jumpToDivider}
            className="rounded border border-neutral-300 px-2 py-0.5 text-xs hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            ここまでへ ↓
          </button>
        )}
      </div>

      {/* The only scrolling area: the controls above stay in place. */}
      <div
        ref={scroller}
        className="-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        <ul className="flex flex-col gap-1">
          {visible.map((s, i) => (
            <Fragment key={s.chartId}>
              {i === dividerIndex && divider}
              <SongRow
                song={s}
                marked={marked.has(s.chartId)}
                canMark={!!signedIn}
                onToggle={toggleListed}
                onToggleTag={toggleTag}
                onEdit={signedIn ? editor.open : undefined}
              />
            </Fragment>
          ))}
          {dividerIndex === filtered.length && visible.length === filtered.length && divider}
        </ul>
        <div ref={sentinel} aria-hidden="true" />
      </div>

      {editor.dialog}
    </>
  );
}
