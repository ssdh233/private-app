-- /anime: when it was last watched; free form, e.g. "2026-12-10" or "2019頃".
alter table public.anime add column last_watched text;
