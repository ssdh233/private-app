"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { isToggleTag } from "./use-edits";
import type { Song } from "./use-songs";

const CHART_URL = "https://pop-toriaezu.com/chart/";
const DIFFICULTY_COLOR: Record<Song["difficulty"], string> = {
  E: "bg-sky-500",
  N: "bg-green-600",
  H: "bg-amber-500",
  EX: "bg-red-600",
};

const TAG_CLASS = "rounded px-1.5 text-[11px] leading-5";
const TAG_OFF_CLASS =
  "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300";

/**
 * One chart row (level, genre/title, memo icon, tags, BPM).
 * Clicking the row toggles the mark, clicking an S乱 / クルパ tag its ON/OFF state; the "⋯" menu opens the chart page or the editor.
 */
export function SongRow({
  song: s,
  marked,
  canMark,
  onToggle,
  onToggleTag,
  onEdit,
  note,
}: {
  song: Song;
  marked: boolean;
  canMark: boolean;
  /** Not needed when canMark is false. */
  onToggle?: (chartId: string) => void;
  onToggleTag: (chartId: string, tag: string) => void;
  /** Omit to hide the edit button. */
  onEdit?: (song: Song) => void;
  /** A small line above the genre / title. */
  note?: ReactNode;
}) {
  return (
    // The whole row toggles for mouse/touch; the level button is the keyboard-accessible toggle
    // (its click bubbles here). The menu stops propagation.
    <li
      onClick={() => canMark && onToggle?.(s.chartId)}
      className={`flex items-center gap-3 rounded-lg border-2 px-1 ${
        canMark ? "cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-900" : ""
      } ${marked ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-transparent"}`}
    >
      <button
        type="button"
        aria-pressed={marked}
        aria-label={`${s.title} をマーク`}
        disabled={!canMark}
        className="flex w-9 shrink-0 flex-col items-center gap-0.5 self-stretch rounded-md py-2"
      >
        <span className="font-mono text-sm font-semibold leading-none">{s.level}</span>
        <span
          className={`rounded px-1 font-mono text-[10px] font-bold leading-4 text-white ${DIFFICULTY_COLOR[s.difficulty]}`}
        >
          {s.difficulty}
        </span>
      </button>
      <span className="min-w-0 flex-1 py-2">
        {note && <span className="block text-xs">{note}</span>}
        {/* Some charts have no genre: show the title as the main line instead. */}
        <span className="flex items-center gap-1">
          <span className="truncate">{s.genre || s.title}</span>
          {s.memo && (
            <span
              role="img"
              aria-label="メモあり"
              title={s.memo}
              className="shrink-0 text-amber-600 dark:text-amber-400"
            >
              <MemoIcon />
            </span>
          )}
        </span>
        {s.genre && <span className="block truncate text-xs text-neutral-500">{s.title}</span>}
        {s.tags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {s.tags.map((t) => {
              if (!isToggleTag(t))
                return (
                  <span key={t} className={`${TAG_CLASS} ${TAG_OFF_CLASS}`}>
                    {t}
                  </span>
                );
              const on = s.doneTags.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  onClick={(e) => {
                    e.stopPropagation(); // not the row's mark
                    onToggleTag(s.chartId, t);
                  }}
                  className={`${TAG_CLASS} ${
                    on
                      ? "bg-sky-500 font-semibold text-white hover:bg-sky-600"
                      : `${TAG_OFF_CLASS} hover:bg-neutral-300 dark:hover:bg-neutral-700`
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right font-mono text-sm">
        <span
          className={`block ${s.bpmEdited ? "text-sky-600 dark:text-sky-400" : ""}`}
          title={s.bpmEdited ? `手入力（自動計算: ${s.autoRealBpm}）` : undefined}
        >
          {s.bpmUnknown ? "???" : s.realBpm}
        </span>
        {(s.bpmUnknown || s.bpm !== String(s.realBpm)) && (
          <span className="block text-xs text-neutral-500">{s.bpm}</span>
        )}
      </span>
      <RowMenu song={s} onEdit={onEdit} />
    </li>
  );
}

const ITEM_CLASS =
  "flex w-full items-center gap-2 px-3 py-2 text-left whitespace-nowrap hover:bg-neutral-100 dark:hover:bg-neutral-900";

/**
 * "⋯" popup with the chart link and the editor. Fixed-positioned so the scrolling song list
 * does not clip it; closes on scroll, outside click and Escape.
 */
function RowMenu({ song: s, onEdit }: { song: Song; onEdit?: (song: Song) => void }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) return setPos(null);
    const r = button.current!.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    // Open upward near the bottom of the screen.
    setPos(r.bottom + 120 > window.innerHeight ? { bottom: window.innerHeight - r.top, right } : { top: r.bottom, right });
  };

  return (
    <span onClick={(e) => e.stopPropagation()} className="shrink-0">
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-label={`${s.title} のメニュー`}
        aria-expanded={!!pos}
        className="rounded-md p-3 leading-none text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        ⋯
      </button>
      {pos && (
        <ul
          ref={menu}
          style={pos}
          className="fixed z-20 min-w-36 rounded-md border border-neutral-200 bg-white py-1 text-sm shadow-lg dark:border-neutral-800 dark:bg-neutral-950"
        >
          <li>
            <a
              href={CHART_URL + encodeURIComponent(s.chartId)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setPos(null)}
              className={ITEM_CLASS}
            >
              <ChartIcon />
              譜面を見る
            </a>
          </li>
          {onEdit && (
            <li>
              <button
                type="button"
                onClick={() => {
                  setPos(null);
                  onEdit(s);
                }}
                className={ITEM_CLASS}
              >
                <PencilIcon />
                編集
              </button>
            </li>
          )}
        </ul>
      )}
    </span>
  );
}

function ChartIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function MemoIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9Z" />
      <path d="M15 3v6h6" />
      <path d="M7 13h10" />
      <path d="M7 17h6" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
