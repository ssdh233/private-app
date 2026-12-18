-- /lol review: look back at each memo 3 days after writing it.
-- On a look back: archive it if it is understood, otherwise push review_at another 3 days.
alter table public.lol_review_memos
  add column review_at timestamptz not null default now() + interval '3 days';

-- Memos written before this: 3 days after they were written.
update public.lol_review_memos set review_at = created_at + interval '3 days';
