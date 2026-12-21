-- /popn/pick: the last pick (conditions and result), shown again on the next visit. null = none yet.
alter table public.popn_settings
  add column if not exists last_pick jsonb;
