-- A gentle reminder when a friend's shared mood is still unanswered: 3+ hours after the share, no reaction
-- and no Little Signal back. Between 9 AM and 9 PM the recipient's time, at most one every 6 hours and once per mood.
-- Follows the Circle "Moods" toggle and per-friend mute (circle_notify).

alter table public.circle_notification_log drop constraint if exists circle_notification_log_kind_check;
alter table public.circle_notification_log add constraint circle_notification_log_kind_check
  check (kind in ('invite','approval','signal','reaction','family_mood','mood','mood_nudge'));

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
    when 'signal' then pr.signals when 'mood' then pr.moods when 'mood_nudge' then pr.moods else pr.reactions end;
  if enabled and p_kind in ('signal','reaction','mood','mood_nudge') and exists(select 1 from circle_friend_settings
     where owner_id=p_user and friend_id=p_actor and muted) then enabled:=false; end if;
  if enabled and p_kind='mood' and exists(select 1 from circle_notification_log l where l.user_id=p_user and l.actor_id=p_actor
     and l.kind='mood' and l.delivered and l.created_at>now()-interval '15 minutes') then enabled:=false; end if;
  select coalesce((select s.nickname from circle_friend_settings s where s.owner_id=p_user and s.friend_id=p_actor),p.display_name)
    into actor_name from circle_profiles p where p.user_id=p_actor;
  body:=case when pr.show_names_in_preview then replace(p_named,'{name}',coalesce(actor_name,'Someone')) else p_private end;
  select jsonb_agg(jsonb_build_object('to',t.token,'title',case p_kind when 'invite' then 'New Circle invite 💌' when 'approval' then 'You''re in the Circle 🎉'
             when 'signal' then 'A Little Signal for you 💛' when 'reaction' then 'Someone reacted 😊'
             when 'mood' then 'Circle mood update' when 'mood_nudge' then 'Check in on your Circle 💛' when 'family_mood' then 'Family update 🏠' else 'MoodPals' end,'body',body,'sound','default',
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

create or replace function public.circle_mood_nudges()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; hr int;
begin
  for r in select distinct on (mr.recipient_id) mr.recipient_id, m.id, m.owner_id, pr.timezone
      from circle_mood_recipients mr
      join circle_shared_moods m on m.id=mr.shared_mood_id
      left join circle_notification_prefs pr on pr.user_id=mr.recipient_id
     where m.stopped_at is null and m.expires_at>now()
       and m.shared_at between now()-interval '12 hours' and now()-interval '3 hours'
       and mr.recipient_id<>m.owner_id
       and not exists(select 1 from family_profiles f where f.profile_user_id=m.owner_id)
       and not exists(select 1 from circle_reactions x where x.shared_mood_id=m.id and x.reactor_id=mr.recipient_id)
       and not exists(select 1 from circle_signals g where g.sender_id=mr.recipient_id and g.recipient_id=m.owner_id and g.sent_at>=m.shared_at)
       and not exists(select 1 from circle_notification_log l where l.user_id=mr.recipient_id and l.kind='mood_nudge'
                      and (l.ref_id=m.id or l.created_at>now()-interval '6 hours'))
     order by mr.recipient_id, m.shared_at desc
  loop
    begin hr:=extract(hour from now() at time zone coalesce(r.timezone,'UTC'));
    exception when others then hr:=extract(hour from now());
    end;
    if hr between 9 and 20 then
      perform circle_notify(r.recipient_id,'mood_nudge',r.owner_id,r.id,
        '{name} shared how they''re feeling. Send a little love 💛',
        'Someone in your Circle shared how they''re feeling. Send a little love 💛','today');
    end if;
  end loop;
end $$;
revoke all on function public.circle_mood_nudges() from public, anon, authenticated;

select cron.schedule('circle-mood-nudges','*/15 * * * *','select public.circle_mood_nudges()');
