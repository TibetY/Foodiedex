-- ============================================================
-- Public "Our Recommendations" page (/recommendations)
--
-- One row names the list the page shows. Only the list's "been" places leave
-- the database, each with its members' average rating. The table has RLS on
-- and no policies, so only the SQL editor (service role) can set it, and
-- anonymous visitors read it only through get_recommendations().
--
-- Safe to run more than once. Also included at the end of schema.sql.
-- ============================================================

create table if not exists public.site_recommendations (
  id         boolean primary key default true check (id), -- at most one row
  list_id    uuid not null references public.lists(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.site_recommendations enable row level security;

create or replace function public.get_recommendations()
returns jsonb language plpgsql security definer stable set search_path = public as $$
declare l public.lists;
begin
  select lists.* into l
    from public.site_recommendations s
    join public.lists on lists.id = s.list_id
    limit 1;
  if l.id is null then return null; end if;

  return jsonb_build_object(
    'list', jsonb_build_object('id', l.id, 'name', l.name, 'description', l.description),
    'owner', null,
    'restaurants', coalesce((
      select jsonb_agg(
        -- Who added a place and which list it is in stay private.
        (to_jsonb(r) - 'added_by' - 'list_id')
          || jsonb_build_object('rating', coalesce(g.avg_rating, r.rating))
        order by r.created_at desc)
      from public.restaurants r
      left join (
        select restaurant_id, round(avg(rating), 2) as avg_rating
        from public.restaurant_ratings
        group by restaurant_id
      ) g on g.restaurant_id = r.id
      where r.list_id = l.id and r.status = 'been'
    ), '[]'::jsonb)
  );
end; $$;

grant execute on function public.get_recommendations() to anon, authenticated;

notify pgrst, 'reload schema';
