-- /lol record: a rank can be recorded without the day it was reached (null = unknown, shown as ???).
alter table public.lol_records alter column reached_on drop not null;
