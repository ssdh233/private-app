-- Lock popn_marks to a single owner account.
-- Even if sign-ups are accidentally re-enabled, other accounts can't touch any rows.
--
-- Before running: replace 00000000-0000-0000-0000-000000000000 below with your
-- User UID (Supabase dashboard → Authentication → Users → your user → User UID).

drop policy if exists "own marks: select" on public.popn_marks;
drop policy if exists "own marks: insert" on public.popn_marks;
drop policy if exists "own marks: delete" on public.popn_marks;

create policy "owner only: select" on public.popn_marks
  for select to authenticated
  using ((select auth.uid()) = '00000000-0000-0000-0000-000000000000'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.popn_marks
  for insert to authenticated
  with check ((select auth.uid()) = '00000000-0000-0000-0000-000000000000'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.popn_marks
  for delete to authenticated
  using ((select auth.uid()) = '00000000-0000-0000-0000-000000000000'::uuid
         and user_id = (select auth.uid()));
