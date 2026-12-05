-- "Marked only" filter for /popn.
alter table public.popn_settings
  add column if not exists marked_only boolean not null default false;
