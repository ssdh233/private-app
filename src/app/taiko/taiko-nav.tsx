import Link from "next/link";
import { TotalTimes } from "./song-timer";
import { AddButton } from "./taiko-add";
import { TimerToggle } from "./timer-toggle";

const TABS = [
  { href: "/taiko", label: "一覧", key: "records" },
  { href: "/taiko/pick", label: "選曲", key: "pick" },
  { href: "/taiko/zenryo", label: "全良", key: "zenryo" },
  { href: "/taiko/stat", label: "統計", key: "stat" },
] as const;

export function TaikoNav({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-2">
      <h1 className="text-2xl font-semibold">太鼓</h1>
      <ul className="flex shrink-0 gap-3 text-sm">
        {TABS.map((t) => (
          <li key={t.key}>
            {t.key === active ? (
              <span aria-current="page" className="font-semibold underline underline-offset-4">
                {t.label}
              </span>
            ) : (
              <Link href={t.href} className="text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100">
                {t.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <TotalTimes />
      <div className="ml-auto flex shrink-0 items-baseline gap-2">
        <TimerToggle />
        <AddButton />
      </div>
    </nav>
  );
}

export function SignInPrompt() {
  return (
    <p className="text-sm text-neutral-500">
      <Link href="/login" className="underline underline-offset-4">
        ログイン
      </Link>
      すると使えます
    </p>
  );
}
