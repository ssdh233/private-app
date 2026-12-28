-- /taiko: whether the song was cleared (read from the screenshot). null = not known, as for results from before this existed.
alter table public.taiko_records add column cleared boolean;
-- Those already there, checked against their screenshots: the ones not cleared have 133 不可 and more, the others at most 46.
update public.taiko_records set cleared = fuka < 100;
