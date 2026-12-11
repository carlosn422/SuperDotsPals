-- A check-in reply is shared with one person, so a Circle share of the same mood right after must not be deduped into it.
create or replace function public.circle_recent_same_mood(p_owner uuid, p_mood text)
returns uuid language sql stable security definer set search_path to 'public' as $function$
  select s.id from circle_shared_moods s
  where s.owner_id=p_owner and s.mood=p_mood and s.stopped_at is null and s.shared_at>now()-interval '5 minutes'
    and not exists(select 1 from circle_checkins c where c.shared_mood_id=s.id)
  order by s.shared_at desc limit 1
$function$;

-- Only the group the user picked gets missed check-in alerts; if that group is deleted, alerts stop instead of widening to Friends.
create or replace function public.circle_missed_checkins()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; tz text; local_now timestamp; day_start timestamptz; m uuid;
begin
  for r in select p.user_id, p.timezone, p.missed_alert_hour, p.missed_alert_group gid
      from circle_notification_prefs p
     where p.missed_alert and not p.missed_paused and p.missed_alert_group is not null
       and not exists(select 1 from family_profiles f where f.profile_user_id=p.user_id)
  loop
    tz:=coalesce(r.timezone,'UTC');
    begin local_now:=now() at time zone tz; exception when others then tz:='UTC'; local_now:=now() at time zone 'UTC'; end;
    continue when extract(hour from local_now)<r.missed_alert_hour or extract(hour from local_now)>=23;
    day_start:=date_trunc('day',local_now) at time zone tz;
    continue when exists(select 1 from wellness_journal j where j.user_id=r.user_id and j.mood is not null and j.created_at>=day_start)
      or exists(select 1 from circle_shared_moods s where s.owner_id=r.user_id and s.shared_at>=day_start)
      or exists(select 1 from circle_notification_log l where l.actor_id=r.user_id and l.kind='missed_checkin' and l.created_at>=day_start);
    for m in select distinct gm.member_id from circle_group_members gm join circle_groups g on g.id=gm.group_id
       where g.id=r.gid and g.owner_id=r.user_id and exists(select 1 from circle_links k where k.status='accepted'
         and k.user_low=least(r.user_id,gm.member_id) and k.user_high=greatest(r.user_id,gm.member_id)) loop
      perform circle_notify(m,'missed_checkin',r.user_id,r.user_id,
        '{name} hasn''t checked in today. Maybe send a little love 💛',
        'Someone in your Circle hasn''t checked in today. Maybe send a little love 💛','person');
    end loop;
  end loop;
end $$;
revoke all on function public.circle_missed_checkins() from public, anon, authenticated;
