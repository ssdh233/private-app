-- /taiko: how much of the play time of a chart is from the last day it was played, for today's total on 一覧.
alter table public.taiko_play_times
  add column day date,                          -- the last day with a change, in the time zone of the browser; null = from before this existed
  add column day_ms bigint not null default 0 check (day_ms >= 0);  -- the part of elapsed_ms from that day
