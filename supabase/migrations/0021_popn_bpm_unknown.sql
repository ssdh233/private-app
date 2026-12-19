-- /popn: a chart whose real BPM cannot be measured (shown as "???").
alter table public.popn_chart_edits
  add column bpm_unknown boolean not null default false;
