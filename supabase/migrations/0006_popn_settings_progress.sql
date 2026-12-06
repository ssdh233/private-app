-- "---ここまで---" divider on /popn, per level: { "<level>": "<chart_id just above the divider>" }.
-- A level with no entry has the divider at the top.
alter table public.popn_settings
  add column if not exists progress jsonb not null default '{}'::jsonb;
