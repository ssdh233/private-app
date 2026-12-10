"use client";

import { useEffect, useId, useRef, useState } from "react";
import { type Candidate, findCandidates, subFor } from "./anilist";
import { type Anime, type AnimeInput, type Part, partKey, type Season, SEASONS, SOURCES } from "./use-anime";

const INPUT_CLASS =
  "w-full min-w-0 rounded-md border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700 dark:bg-neutral-950";

/** Existing values, most used first, offered as suggestions. */
export type Suggestions = {
  titles: string[];
  subs: string[];
  studios: string[];
  flags: string[];
};

/** A part as edited in the form (year as typed). */
type PartDraft = {
  /** React key */
  key: number;
  sub: string;
  studio: string;
  airedYear: string;
  airedSeason: Season | "";
  anilistId: number | null;
};

let nextKey = 0;
const toDraft = (p: Part): PartDraft => ({
  key: nextKey++,
  sub: p.sub,
  studio: p.studio ?? "",
  airedYear: p.airedYear === null ? "" : String(p.airedYear),
  airedSeason: p.airedSeason ?? "",
  anilistId: p.anilistId,
});

const parseYear = (text: string): number | null | undefined => {
  if (text.trim() === "") return null;
  const y = Number(text);
  return Number.isInteger(y) && y >= 1900 && y <= 2200 ? y : undefined; // undefined = invalid
};

const fromDraft = (d: PartDraft): Part => ({
  sub: d.sub.trim(),
  studio: d.studio.trim() || null,
  airedYear: parseYear(d.airedYear) ?? null,
  airedSeason: d.airedSeason || null,
  anilistId: d.anilistId,
});

/** Add or edit one anime. `anime` null = new entry. Render with a key per entry. */
export function AnimeDialog({
  anime,
  suggestions,
  onSave,
  onDelete,
  onClose,
}: {
  anime: Anime | null;
  suggestions: Suggestions;
  onSave: (id: string | null, input: AnimeInput) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [title, setTitle] = useState(anime?.title ?? "");
  const [thumbnail, setThumbnail] = useState(anime?.thumbnail ?? "");
  const [source, setSource] = useState(anime?.source ?? "");
  const [parts, setParts] = useState<PartDraft[]>(() => (anime?.parts ?? []).map(toDraft));
  const [flags, setFlags] = useState(anime?.flags ?? []);
  const [comment, setComment] = useState(anime?.comment ?? "");
  const [lastWatched, setLastWatched] = useState(anime?.lastWatched ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Autofill candidates: searched shortly after the title stops changing.
  // An existing entry is not searched until its title is edited (or on demand).
  const [query, setQuery] = useState<{ title: string } | null>(null);
  const [candidates, setCandidates] = useState<{
    title: string;
    list: Candidate[] | null;
    error: string | null;
  } | null>(null);
  // The search keyword follows the title until it is edited (null = follows).
  const [ownKeyword, setOwnKeyword] = useState<string | null>(null);
  const keyword = (ownKeyword ?? title).trim();
  useEffect(() => {
    if (!keyword || (anime && ownKeyword === null && keyword === anime.title)) return;
    // Already searched (this effect re-runs when query changes).
    if (query?.title === keyword) return;
    const timer = setTimeout(() => setQuery({ title: keyword }), 1000);
    return () => clearTimeout(timer);
  }, [keyword, anime, ownKeyword, query]);
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    findCandidates(query.title).then(
      (list) => !cancelled && setCandidates({ title: query.title, list, error: null }),
      (e: unknown) =>
        !cancelled &&
        setCandidates({ title: query.title, list: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [query]);
  const searching = query !== null && candidates?.title !== query.title;

  const selectedIds = new Set(parts.map((p) => p.anilistId).filter((x): x is number => x !== null));

  /** Selecting a candidate adds it as a part (in broadcast order); selecting it again removes it. */
  const toggle = (c: Candidate) => {
    if (selectedIds.has(c.anilistId)) {
      setParts(parts.filter((p) => p.anilistId !== c.anilistId));
      return;
    }
    const part: Part = {
      sub: subFor(c, title) ?? subFor(c, keyword) ?? c.title,
      studio: c.studio,
      airedYear: c.airedYear,
      airedSeason: c.airedSeason,
      anilistId: c.anilistId,
    };
    setParts(
      [...parts, toDraft(part)].sort((a, b) => partKey(fromDraft(a)) - partKey(fromDraft(b))),
    );
    if (!thumbnail.trim() && c.thumbnail) setThumbnail(c.thumbnail);
    if (!source && c.source) setSource(c.source);
  };

  const updatePart = (key: number, change: Partial<PartDraft>) =>
    setParts(parts.map((p) => (p.key === key ? { ...p, ...change } : p)));

  const yearInvalid = parts.some((p) => parseYear(p.airedYear) === undefined);
  const canSave = title.trim() !== "" && !yearInvalid && !busy;

  const save = async () => {
    setBusy(true);
    const err = await onSave(anime?.id ?? null, {
      title: title.trim(),
      thumbnail: thumbnail.trim() || null,
      source: source || null,
      parts: parts.map(fromDraft),
      flags,
      comment: comment.trim() || null,
      lastWatched: lastWatched.trim() || null,
    });
    setBusy(false);
    if (err) setError(`保存に失敗しました: ${err}`);
    else dialog.current?.close();
  };

  const del = async () => {
    if (!anime || !confirm(`「${anime.title}」を削除しますか？`)) return;
    setBusy(true);
    const err = await onDelete(anime.id);
    setBusy(false);
    if (err) setError(`削除に失敗しました: ${err}`);
    else dialog.current?.close();
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100%-2rem))] rounded-lg border border-neutral-300 bg-white p-0 text-neutral-900 backdrop:bg-black/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) save();
        }}
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold">{anime ? "編集" : "アニメを追加"}</p>
          {/* Only this button (or Esc / キャンセル) closes it: a click outside does not. */}
          <button
            type="button"
            aria-label="閉じる"
            onClick={() => dialog.current?.close()}
            className="-m-1 rounded px-2 py-0.5 text-lg leading-none text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            ×
          </button>
        </div>

        <label className="flex min-w-0 flex-col gap-1 text-sm">
          <span>アニメの名前</span>
          <input
            list={`${id}-titles`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            autoFocus={!anime}
            className={INPUT_CLASS}
          />
          <Datalist id={`${id}-titles`} values={suggestions.titles} />
        </label>

        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor={`${id}-keyword`}>候補の検索キーワード</label>
          <div className="flex gap-1">
            <input
              id={`${id}-keyword`}
              type="search"
              value={ownKeyword ?? title}
              onChange={(e) => setOwnKeyword(e.target.value)}
              onKeyDown={(e) => {
                // Enter searches now instead of saving the form.
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (keyword) setQuery({ title: keyword });
                }
              }}
              placeholder="アニメの名前で検索します"
              className={INPUT_CLASS}
            />
            {ownKeyword !== null && (
              <button
                type="button"
                onClick={() => setOwnKeyword(null)}
                className="shrink-0 rounded-md border border-neutral-300 px-2 text-xs hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
              >
                名前に戻す
              </button>
            )}
          </div>
        </div>

        <CandidateList
          candidates={candidates?.title === query?.title ? candidates : null}
          searching={searching}
          selectedIds={selectedIds}
          onToggle={toggle}
          onSearch={anime && keyword && !query ? () => setQuery({ title: keyword }) : null}
          onRetry={() => {
            if (!query) return;
            setCandidates(null);
            setQuery({ ...query });
          }}
        />

        <div className="flex flex-col gap-1 text-sm">
          <span>サブ・制作会社・放送時期</span>
          {parts.length > 0 && (
            <ul className="flex flex-col gap-2">
              {parts.map((p) => (
                <li
                  key={p.key}
                  className="flex flex-col gap-1 rounded-md border border-neutral-200 p-2 dark:border-neutral-800"
                >
                  <div className="flex gap-1">
                    <input
                      list={`${id}-subs`}
                      aria-label="サブ"
                      value={p.sub}
                      onChange={(e) => updatePart(p.key, { sub: e.target.value })}
                      placeholder="サブ（第2期 など、空欄可）"
                      className={INPUT_CLASS}
                    />
                    <button
                      type="button"
                      aria-label="この行を削除"
                      onClick={() => setParts(parts.filter((x) => x.key !== p.key))}
                      className="shrink-0 rounded px-2 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                    >
                      ×
                    </button>
                  </div>
                  <div className="flex gap-1">
                    <input
                      list={`${id}-studios`}
                      aria-label="制作会社"
                      value={p.studio}
                      onChange={(e) => updatePart(p.key, { studio: e.target.value })}
                      placeholder="制作会社"
                      className={INPUT_CLASS}
                    />
                    <div className="flex w-36 shrink-0 gap-1">
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label="放送年"
                        value={p.airedYear}
                        onChange={(e) => updatePart(p.key, { airedYear: e.target.value })}
                        placeholder="年"
                        className={`${INPUT_CLASS} font-mono ${
                          parseYear(p.airedYear) === undefined ? "border-red-500 dark:border-red-500" : ""
                        }`}
                      />
                      <select
                        aria-label="放送クール"
                        value={p.airedSeason}
                        onChange={(e) => updatePart(p.key, { airedSeason: e.target.value as Season | "" })}
                        className={`${INPUT_CLASS} w-auto`}
                      >
                        <option value="">-</option>
                        {SEASONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Datalist id={`${id}-subs`} values={suggestions.subs} />
          <Datalist id={`${id}-studios`} values={suggestions.studios} />
          {yearInvalid && <span className="text-xs text-red-600">年が正しくありません</span>}
          <button
            type="button"
            onClick={() =>
              setParts([...parts, toDraft({ sub: "", studio: null, airedYear: null, airedSeason: null, anilistId: null })])
            }
            className="self-start rounded border border-dashed border-neutral-400 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-400 dark:hover:bg-neutral-900"
          >
            ＋ 手動で追加
          </button>
        </div>

        <div className="flex gap-3">
          <div className="aspect-[2/3] w-20 shrink-0 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800">
            {thumbnail.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbnail.trim()} alt="" className="size-full object-cover" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label className="flex flex-col gap-1 text-sm">
              <span>サムネ（画像URL）</span>
              <input
                type="url"
                value={thumbnail}
                onChange={(e) => setThumbnail(e.target.value)}
                placeholder="https://…"
                className={INPUT_CLASS}
              />
            </label>
            <div className="flex flex-col gap-1 text-sm">
              <span>分類</span>
              <div role="radiogroup" aria-label="分類" className="flex flex-wrap gap-1">
                {SOURCES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={source === s}
                    // Tapping the selected one clears it.
                    onClick={() => setSource(source === s ? "" : s)}
                    className={`rounded-md border px-2 py-0.5 text-xs ${
                      source === s
                        ? "border-[#257de0] bg-[#257de0] text-white"
                        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <LastWatchedInput value={lastWatched} onChange={setLastWatched} />

        <ChipInput label="フラグ" values={flags} onChange={setFlags} suggestions={suggestions.flags} />

        <label className="flex flex-col gap-1 text-sm">
          <span>コメント</span>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className={`${INPUT_CLASS} resize-y`}
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex gap-2">
          {anime && (
            <button
              type="button"
              onClick={del}
              disabled={busy}
              className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900 dark:hover:bg-red-950"
            >
              削除
            </button>
          )}
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="ml-auto rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            キャンセル
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="rounded-md bg-[#257de0] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40 dark:bg-[#338ced]"
          >
            {busy ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function CandidateList({
  candidates,
  searching,
  selectedIds,
  onToggle,
  onSearch,
  onRetry,
}: {
  candidates: { list: Candidate[] | null; error: string | null } | null;
  searching: boolean;
  selectedIds: ReadonlySet<number>;
  onToggle: (c: Candidate) => void;
  /** Shown as a button when no search has run yet. */
  onSearch: (() => void) | null;
  onRetry: () => void;
}) {
  if (onSearch)
    return (
      <button
        type="button"
        onClick={onSearch}
        className="self-start rounded border border-dashed border-neutral-400 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-400 dark:hover:bg-neutral-900"
      >
        AniList から候補を探す
      </button>
    );
  if (searching) return <p className="text-xs text-neutral-500">候補を検索中…</p>;
  if (!candidates) return null;
  if (candidates.error)
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs text-red-600">
        候補の取得に失敗しました: {candidates.error}
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-neutral-400 px-2 py-0.5 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-900"
        >
          再試行
        </button>
        <span className="w-full text-neutral-500">1分ほど待ってから再試行してください</span>
      </p>
    );
  if (!candidates.list?.length) return <p className="text-xs text-neutral-500">候補が見つかりません</p>;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-neutral-500">候補（タップで追加／もう一度タップで外す。複数選べます）</p>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {candidates.list.map((c) => {
          const meta = [c.airedYear && `${c.airedYear}${c.airedSeason ?? ""}`, c.format]
            .filter(Boolean)
            .join(" ");
          return (
          <li key={c.anilistId} className="w-20 shrink-0">
            <button
              type="button"
              onClick={() => onToggle(c)}
              aria-pressed={selectedIds.has(c.anilistId)}
              // Full text on hover (the name is clamped to 3 lines).
              title={[c.title, c.romaji !== c.title && c.romaji, meta, c.studio].filter(Boolean).join("\n")}
              className={`group flex w-full flex-col gap-1 rounded p-0.5 text-left ${
                selectedIds.has(c.anilistId) ? "ring-2 ring-[#257de0]" : "hover:bg-neutral-100 dark:hover:bg-neutral-900"
              }`}
            >
              <span className="relative aspect-[2/3] w-full overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800">
                {c.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
                )}
                {selectedIds.has(c.anilistId) && (
                  <span className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-[#257de0] text-xs text-white">
                    ✓
                  </span>
                )}
              </span>
              <span className="line-clamp-3 text-[11px] leading-tight break-all group-hover:line-clamp-none">
                {c.title}
              </span>
              <span className="font-mono text-[10px] text-neutral-500">{meta}</span>
            </button>
          </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Today as YYYY-MM-DD (local time). */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Empty by default; today's date is offered as the placeholder and taken with Tab (or 今日). */
function LastWatchedInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id}>最後に見た時期</label>
      <div className="flex gap-1">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Tab on an empty field fills in today (and stays); Tab again moves on.
            if (e.key === "Tab" && !e.shiftKey && value === "") {
              e.preventDefault();
              onChange(today());
            }
          }}
          placeholder={`${today()}（Tab で入力）`}
          className={`${INPUT_CLASS} font-mono`}
        />
        <button
          type="button"
          onClick={() => onChange(today())}
          className="shrink-0 rounded-md border border-neutral-300 px-2 text-xs hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
        >
          今日
        </button>
      </div>
    </div>
  );
}

function Datalist({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}

/** Free-form tag list: type and Enter to add, × to remove, or pick a suggestion. */
function ChipInput({
  label,
  values,
  onChange,
  suggestions,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  suggestions: string[];
}) {
  const id = useId();
  const [input, setInput] = useState("");
  const add = (raw: string) => {
    const v = raw.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setInput("");
  };
  const rest = suggestions.filter((s) => !values.includes(s));

  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {values.map((v) => (
            <li
              key={v}
              className="flex items-center gap-1 rounded bg-neutral-200 py-0.5 pr-1 pl-2 text-xs dark:bg-neutral-800"
            >
              {v}
              <button
                type="button"
                aria-label={`「${v}」を外す`}
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="rounded px-1 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        list={`${id}-list`}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onBlur={() => add(input)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing && input.trim()) {
            e.preventDefault();
            add(input);
          }
        }}
        placeholder={`${label}を入力して Enter`}
        className={INPUT_CLASS}
      />
      <Datalist id={`${id}-list`} values={rest} />
      {rest.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {rest.slice(0, 12).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded border border-dashed border-neutral-400 px-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-400 dark:hover:bg-neutral-900"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
