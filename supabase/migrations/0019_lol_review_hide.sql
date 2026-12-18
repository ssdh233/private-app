-- /lol review: hide a memo's own / opponent champion, i.e. the memo holds regardless of that champion.
-- The champion ids stay stored, so the game the memo came from is still known.
alter table public.lol_review_memos
  add column hide_champ boolean not null default false,
  add column hide_opp boolean not null default false;
