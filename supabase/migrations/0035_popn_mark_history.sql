-- /popn/history: when charts were marked and unmarked. Written only by the trigger below.
create table public.popn_mark_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chart_id text not null,
  marked boolean not null,               -- true = marked, false = unmarked
  created_at timestamptz not null default now()
);

create index popn_mark_history_chart on public.popn_mark_history (user_id, chart_id, created_at);

alter table public.popn_mark_history enable row level security;

-- Owner only (same account as 0002). Read only: there is no insert / update / delete policy.
create policy "owner only: select" on public.popn_mark_history
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

grant select on public.popn_mark_history to authenticated;

-- Marking and unmarking a chart (or the other way round) on the same day cancel out: no entry is left.
-- A day starts at 5:00 Japan time, as in src/lib/day-start.ts.
create function public.popn_log_mark() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_marked constant boolean := tg_op = 'INSERT';
  changed public.popn_marks;
  today constant timestamptz :=
    (date_trunc('day', (now() at time zone 'Asia/Tokyo') - interval '5 hours') + interval '5 hours')
      at time zone 'Asia/Tokyo';
begin
  if is_marked then changed := new; else changed := old; end if;

  delete from public.popn_mark_history h
    where h.user_id = changed.user_id and h.chart_id = changed.chart_id
      and h.marked <> is_marked and h.created_at >= today;
  if not found then
    -- The user is already gone when their marks are deleted along with the account.
    insert into public.popn_mark_history (user_id, chart_id, marked)
      select changed.user_id, changed.chart_id, is_marked
      where exists (select from auth.users u where u.id = changed.user_id);
  end if;
  return null;
end;
$$;

create trigger popn_log_mark
  after insert or delete on public.popn_marks
  for each row execute function public.popn_log_mark();
