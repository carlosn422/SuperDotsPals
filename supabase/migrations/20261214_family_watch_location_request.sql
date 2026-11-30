-- Parents can ask a family watch for a fresh location when they open the kid's profile.
-- The watch checks for a pending request while its app is open and answers with a new GPS point.

create table if not exists public.family_watch_location_requests(
  profile_user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.family_watch_location_requests enable row level security;
revoke all on table public.family_watch_location_requests from public, anon, authenticated;

create or replace function public.family_watch_request_location(p_profile uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not exists(select 1 from family_profiles f where f.profile_user_id=p_profile and f.owner_id=auth.uid()) then return; end if;
  insert into family_watch_location_requests(profile_user_id,requested_at) values(p_profile,now())
  on conflict(profile_user_id) do update set requested_at=excluded.requested_at;
end $function$;

-- True when the owner asked within the last 10 minutes and no newer location has been sent since.
create or replace function public.family_watch_location_requested()
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists(
    select 1 from family_watch_location_requests r
    left join family_watch_locations l on l.profile_user_id=r.profile_user_id
    where r.profile_user_id=auth.uid()
      and r.requested_at>now()-interval '10 minutes'
      and (l.recorded_at is null or l.recorded_at<r.requested_at))
$function$;

revoke all on function public.family_watch_request_location(uuid) from public, anon;
revoke all on function public.family_watch_location_requested() from public, anon;
grant execute on function public.family_watch_request_location(uuid) to authenticated;
grant execute on function public.family_watch_location_requested() to authenticated;
