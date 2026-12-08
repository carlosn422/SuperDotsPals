-- Check-ins between friends, and an optional alert to your Circle when you miss your daily check-in.
-- 1) circle_ask_checkin: ask a friend how they are. One open request per pair at a time (12 h), so no repeat pushes.
-- 2) circle_answer_checkin: the friend picks a mood (shared only with the asker for 24 h, and logged to their diary) or "Not now".
--    The asker gets the usual mood push from the circle_mood_recipients trigger.
-- 3) circle_missed_checkins (cron): if you turned it on and haven't checked in by your chosen hour, one gentle push to one group, once a day.

create table if not exists public.circle_checkins (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  declined_at timestamptz,
  shared_mood_id uuid references public.circle_shared_moods(id) on delete set null,
  check (requester_id<>recipient_id)
);
create index if not exists circle_checkins_recipient on public.circle_checkins(recipient_id, created_at desc);
create index if not exists circle_checkins_requester on public.circle_checkins(requester_id, created_at desc);
alter table public.circle_checkins enable row level security;
drop policy if exists cc_select on public.circle_checkins;
create policy cc_select on public.circle_checkins for select to authenticated
  using ((select auth.uid()) in (requester_id, recipient_id));
grant select on public.circle_checkins to authenticated;

alter table public.circle_notification_prefs add column if not exists missed_alert boolean not null default false;
alter table public.circle_notification_prefs add column if not exists missed_alert_hour smallint not null default 20 check (missed_alert_hour between 10 and 22);
alter table public.circle_notification_prefs add column if not exists missed_alert_group uuid references public.circle_groups(id) on delete set null;
alter table public.circle_notification_prefs add column if not exists missed_paused boolean not null default false;

alter table public.circle_notification_log drop constraint if exists circle_notification_log_kind_check;
alter table public.circle_notification_log add constraint circle_notification_log_kind_check
  check (kind in ('invite','approval','signal','reaction','family_mood','mood','mood_nudge','checkin','missed_checkin'));

create or replace function public.circle_notify(p_user uuid, p_kind text, p_actor uuid, p_ref uuid, p_named text, p_private text, p_route text)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare pr circle_notification_prefs; enabled boolean; msgs jsonb; toks text[]; actor_name text; body text; rid bigint;
begin
  select * into pr from circle_notification_prefs where user_id=p_user;
  if not found then
    pr.user_id:=p_user; pr.invites:=true; pr.approvals:=true; pr.signals:=true; pr.reactions:=true; pr.moods:=true;
    pr.show_names_in_preview:=true; pr.show_mood_on_lock_screen:=false;
  end if;
  enabled:=case p_kind when 'invite' then pr.invites when 'approval' then pr.approvals
    when 'signal' then pr.signals when 'checkin' then pr.signals
    when 'mood' then pr.moods when 'mood_nudge' then pr.moods when 'missed_checkin' then pr.moods
    else pr.reactions end;
  if enabled and p_kind in ('signal','reaction','mood','mood_nudge','checkin','missed_checkin') and exists(select 1 from circle_friend_settings
     where owner_id=p_user and friend_id=p_actor and muted) then enabled:=false; end if;
  if enabled and p_kind='mood' and exists(select 1 from circle_notification_log l where l.user_id=p_user and l.actor_id=p_actor
     and l.kind='mood' and l.delivered and l.created_at>now()-interval '15 minutes') then enabled:=false; end if;
  select coalesce((select s.nickname from circle_friend_settings s where s.owner_id=p_user and s.friend_id=p_actor),p.display_name)
    into actor_name from circle_profiles p where p.user_id=p_actor;
  body:=case when pr.show_names_in_preview then replace(p_named,'{name}',coalesce(actor_name,'Someone')) else p_private end;
  select jsonb_agg(jsonb_build_object('to',t.token,'title',case p_kind when 'invite' then 'New Circle invite 💌' when 'approval' then 'You''re in the Circle 🎉'
             when 'signal' then 'A Little Signal for you 💛' when 'reaction' then 'Someone reacted 😊'
             when 'mood' then 'Circle mood update' when 'mood_nudge' then 'Check in on your Circle 💛' when 'family_mood' then 'Family update 🏠'
             when 'checkin' then 'Just checking in 💛' when 'missed_checkin' then 'Check in on your Circle 💛'
             else 'MoodPals' end,'body',body,'sound','default',
           'data',jsonb_build_object('action','circle','route',p_route,'ref',p_ref)) order by t.token),
         array_agg(t.token order by t.token)
    into msgs,toks from circle_push_tokens t where t.user_id=p_user;
  insert into circle_notification_log(user_id,kind,actor_id,ref_id,delivered)
    values(p_user,p_kind,p_actor,p_ref,enabled and msgs is not null);
  if enabled and msgs is not null then
    rid:=net.http_post(url:='https://exp.host/--/api/v2/push/send',body:=msgs,
      headers:='{"Content-Type":"application/json","Accept":"application/json"}'::jsonb);
    insert into circle_push_requests(request_id,kind,tokens) values(rid,'send',toks) on conflict do nothing;
  end if;
end $function$;

create or replace function public.circle_ask_checkin(p_friend uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid:=circle_uid(); cid uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not circle_are_friends(me,p_friend) then raise exception 'This person isn''t in your Circle'; end if;
  perform pg_advisory_xact_lock(hashtext('circle_checkin:'||me::text||p_friend::text));
  select id into cid from circle_checkins where requester_id=me and recipient_id=p_friend
    and answered_at is null and declined_at is null and created_at>now()-interval '12 hours' order by created_at desc limit 1;
  if found then return cid; end if;
  insert into circle_checkins(requester_id,recipient_id) values(me,p_friend) returning id into cid;
  perform circle_notify(p_friend,'checkin',me,cid,'{name} is checking in. How are you feeling? 💛',
    'Someone in your Circle is checking in. How are you feeling? 💛','checkin');
  return cid;
end $$;

-- p_mood null = "Not now": the request closes quietly.
create or replace function public.circle_answer_checkin(p_id uuid, p_mood text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid:=circle_uid(); r circle_checkins; mid uuid;
begin
  if p_mood is not null and p_mood not in ('Joyful','Calm','Sad','Angry','Anxious','Tired') then raise exception 'Invalid mood'; end if;
  select * into r from circle_checkins where id=p_id and recipient_id=me for update;
  if not found then raise exception 'Check-in not found'; end if;
  if r.answered_at is not null or r.declined_at is not null then return r.shared_mood_id; end if;
  if p_mood is null then update circle_checkins set declined_at=now() where id=p_id; return null; end if;
  if not circle_are_friends(me,r.requester_id) then raise exception 'This person isn''t in your Circle anymore'; end if;
  insert into circle_shared_moods(owner_id,mood,group_ids,client_event_id) values(me,p_mood,'{}',p_id) returning id into mid;
  insert into circle_mood_recipients(shared_mood_id,recipient_id) values(mid,r.requester_id);
  insert into wellness_journal(user_id,entry_type,body,mood,occurred_at) values(me,'reflection','Mood check-in',p_mood,now());
  update circle_checkins set answered_at=now(),shared_mood_id=mid where id=p_id;
  return mid;
end $$;
revoke all on function public.circle_ask_checkin(uuid) from public, anon;
revoke all on function public.circle_answer_checkin(uuid,text) from public, anon;
grant execute on function public.circle_ask_checkin(uuid) to authenticated;
grant execute on function public.circle_answer_checkin(uuid,text) to authenticated;

create or replace function public.circle_missed_checkins()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; tz text; local_now timestamp; day_start timestamptz; m uuid;
begin
  for r in select p.user_id, p.timezone, p.missed_alert_hour,
      coalesce(p.missed_alert_group,(select g.id from circle_groups g where g.owner_id=p.user_id and g.is_default limit 1)) gid
      from circle_notification_prefs p
     where p.missed_alert and not p.missed_paused
       and not exists(select 1 from family_profiles f where f.profile_user_id=p.user_id)
  loop
    tz:=coalesce(r.timezone,'UTC');
    begin local_now:=now() at time zone tz; exception when others then tz:='UTC'; local_now:=now() at time zone 'UTC'; end;
    continue when extract(hour from local_now)<r.missed_alert_hour or extract(hour from local_now)>=23 or r.gid is null;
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

select cron.schedule('circle-missed-checkins','*/15 * * * *','select public.circle_missed_checkins()');
