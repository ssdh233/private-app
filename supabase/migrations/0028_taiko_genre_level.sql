-- /taiko: genre (read from the screenshot) and level (★, typed in). null = unknown.
alter table public.taiko_records
  add column genre text,
  add column level int check (level between 1 and 10);
