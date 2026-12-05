import songs from "@/data/popn.json";

export default function Popn() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">popn</h1>
      <p className="mb-4 text-sm text-neutral-500">{songs.length} 曲</p>

      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {songs.map((s) => (
          <li key={s.url}>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <span className="w-8 shrink-0 text-center font-mono text-sm font-semibold">
                {s.level}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.title}</span>
                <span className="block truncate text-xs text-neutral-500">{s.genre}</span>
              </span>
              <span className="shrink-0 text-right font-mono text-sm">
                <span className="block">{s.realBpm}</span>
                {s.bpm !== String(s.realBpm) && (
                  <span className="block text-xs text-neutral-500">{s.bpm}</span>
                )}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
