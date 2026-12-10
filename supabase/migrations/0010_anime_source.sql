-- /anime: replace genres with the source classification (オリジナル / 漫画 / ラノベ / ゲーム / …).
alter table public.anime drop column genres;
alter table public.anime add column source text;   -- free text; the UI offers fixed choices
