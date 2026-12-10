-- /anime: one row per anime (title), with its seasons / sequels as `parts`.
-- parts: [{ "sub": "第2期", "studio": "MAPPA", "airedYear": 2021, "airedSeason": "冬", "anilistId": 110277 }, ...]
alter table public.anime add column parts jsonb not null default '[]'::jsonb;

-- Each existing row becomes a one-part anime.
update public.anime set parts = jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
  'sub', sub,
  'studio', studio,
  'airedYear', aired_year,
  'airedSeason', aired_season,
  'anilistId', anilist_id
)));

-- Rows with the same title are merged into the oldest one: parts in broadcast order,
-- flags united, first thumbnail / 分類, comments joined. (Subqueries see the rows as
-- they were before this update.)
update public.anime k set
  parts = (
    select jsonb_agg(b.parts -> 0 order by b.aired_year nulls last,
                     array_position(array['冬', '春', '夏', '秋'], b.aired_season) nulls last,
                     b.created_at)
    from public.anime b where b.user_id = k.user_id and b.title = k.title),
  flags = (
    select coalesce(array_agg(distinct f), '{}')
    from public.anime b cross join unnest(b.flags) f
    where b.user_id = k.user_id and b.title = k.title),
  thumbnail = (
    select b.thumbnail from public.anime b
    where b.user_id = k.user_id and b.title = k.title and b.thumbnail is not null
    order by b.created_at, b.id limit 1),
  source = (
    select b.source from public.anime b
    where b.user_id = k.user_id and b.title = k.title and b.source is not null
    order by b.created_at, b.id limit 1),
  comment = (
    select string_agg(b.comment, E'\n' order by b.created_at, b.id) from public.anime b
    where b.user_id = k.user_id and b.title = k.title and b.comment is not null)
where k.id = (
  select b.id from public.anime b where b.user_id = k.user_id and b.title = k.title
  order by b.created_at, b.id limit 1);

delete from public.anime a
where exists (
  select 1 from public.anime b
  where b.user_id = a.user_id and b.title = a.title
    and (b.created_at, b.id) < (a.created_at, a.id));

alter table public.anime
  drop column sub,
  drop column studio,
  drop column aired_year,
  drop column aired_season,
  drop column anilist_id;
