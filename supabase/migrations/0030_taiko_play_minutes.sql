-- /taiko: how long the song was played, in minutes (from the timer of the 選曲 page, or typed in).
-- 0 = not measured, as for every result from before this existed.
alter table public.taiko_records add column play_minutes int not null default 0 check (play_minutes >= 0);
