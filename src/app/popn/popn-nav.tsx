import Link from "next/link";

const TABS = [
  { href: "/popn", label: "一覧", key: "list" },
  { href: "/popn/stat", label: "統計", key: "stat" },
  { href: "/popn/pick", label: "選曲", key: "pick" },
  { href: "/popn/history", label: "履歴", key: "history" },
] as const;

export function PopnNav({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="mb-4 flex items-baseline gap-4">
      <h1 className="text-2xl font-semibold">popn</h1>
      <ul className="flex gap-3 text-sm">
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
    </nav>
  );
}
