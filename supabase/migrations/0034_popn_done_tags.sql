-- /popn: the chart's tags that are ON (S乱… = cleared with S乱, クルパ… = クルパ done). Always a subset of tags.
alter table public.popn_chart_edits
  add column done_tags text[] not null default '{}';
