"use client";

import { useId, useState } from "react";
import { findTitles } from "./search";

const MAX_FOUND = 8;

/** The title of a song; while typing, titles of the song data to choose from. */
export function TitleInput({
  id,
  value,
  onChange,
  className,
}: {
  id: string;
  value: string;
  onChange: (title: string) => void;
  className: string;
}) {
  const listId = useId();
  /** Only after something was typed. */
  const [typing, setTyping] = useState(false);
  /** The highlighted title; -1 = none: Enter saves the form as usual. */
  const [active, setActive] = useState(-1);
  const found = typing ? findTitles(value, MAX_FOUND) : [];
  // Nothing to choose when the title is complete.
  const open = found.length > 0 && !(found.length === 1 && found[0].title === value);

  const choose = (title: string) => {
    onChange(title);
    setTyping(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <input
        id={id}
        required
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setTyping(true);
          setActive(-1);
        }}
        onBlur={() => setTyping(false)}
        onKeyDown={(e) => {
          if (!open || e.nativeEvent.isComposing) return;
          const n = found.length;
          if (e.key === "ArrowDown") setActive((active + 1) % n);
          else if (e.key === "ArrowUp") setActive(active <= 0 ? n - 1 : active - 1);
          else if (e.key === "Enter" && active >= 0) choose(found[active].title);
          else if (e.key === "Escape") setTyping(false); // closes the list, not the popup around it
          else return;
          e.preventDefault();
        }}
        className={className}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="曲名の候補"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-md border border-neutral-300 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-950"
        >
          {found.map((t, i) => (
            <li
              key={t.title}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} // the input keeps the focus
              onClick={() => choose(t.title)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline gap-3 px-2 py-1.5 ${
                i === active ? "bg-neutral-200 dark:bg-neutral-800" : ""
              }`}
            >
              <span className="min-w-0 flex-1">{t.title}</span>
              <span className="shrink-0 text-xs text-neutral-500">{t.genre}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
