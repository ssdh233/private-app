-- /taiko: the title as the OCR read it. When it is read the same way again, the title saved with it is used.
-- null = saved before this existed, or nothing was read.
alter table public.taiko_records add column read_title text;
