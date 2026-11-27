begin;

create table public.trail_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 32)
);

create table public.trail_completions (
  user_id uuid not null references auth.users on delete cascade,
  trail_id text not null check (
    trail_id in ('featured:chautauqua', 'featured:hooker-valley')
    or trail_id ~ '^osm:[1-9][0-9]{0,14}$'
  ),
  primary key (user_id, trail_id)
);

alter table public.trail_profiles enable row level security;
alter table public.trail_completions enable row level security;
revoke all on public.trail_profiles, public.trail_completions from public, anon, authenticated;
grant select, insert, update on public.trail_profiles to authenticated;
grant select, insert on public.trail_completions to authenticated;

create policy own_trail_profile on public.trail_profiles
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy own_trail_completions on public.trail_completions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy insert_own_trail_completions on public.trail_completions
  for insert to authenticated with check ((select auth.uid()) = user_id);

create function public.my_trail_completions()
returns table (trail_id text)
language sql stable security invoker set search_path = ''
as $$
  select c.trail_id from public.trail_completions c where c.user_id = (select auth.uid());
$$;
revoke all on function public.my_trail_completions() from public;
grant execute on function public.my_trail_completions() to authenticated;

create function public.trail_leaderboard()
returns table (display_name text, trail_count bigint, points bigint)
language sql stable security definer set search_path = ''
as $$
  select p.display_name, count(*), count(*) * 100
  from public.trail_profiles p
  join public.trail_completions c using (user_id)
  group by p.user_id, p.display_name
  order by count(*) desc, p.display_name, p.user_id
  limit 50;
$$;
revoke all on function public.trail_leaderboard() from public;
grant execute on function public.trail_leaderboard() to anon, authenticated;

commit;
