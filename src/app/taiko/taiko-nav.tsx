import Link from "next/link";

const TABS = [
  { href: "/taiko", label: "追加", key: "add" },
  { href: "/taiko/records", label: "一覧", key: "records" },
] as const;

export function TaikoNav({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="mb-4 flex items-baseline gap-4">
      <h1 className="text-2xl font-semibold">太鼓</h1>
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

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
