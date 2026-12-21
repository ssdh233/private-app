-- /popn: free-text memo per chart. A chart whose edits are all empty (memo included) has no row.
alter table public.popn_chart_edits
  add column memo text not null default '';
