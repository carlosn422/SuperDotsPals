-- Friendly push titles per Circle notification kind instead of always "MoodPals". Body, prefs and routing are unchanged.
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
    when 'signal' then pr.signals when 'mood' then pr.moods else pr.reactions end;
  if enabled and p_kind in ('signal','reaction','mood') and exists(select 1 from circle_friend_settings
     where owner_id=p_user and friend_id=p_actor and muted) then enabled:=false; end if;
  if enabled and p_kind='mood' and exists(select 1 from circle_notification_log l where l.user_id=p_user and l.actor_id=p_actor
     and l.kind='mood' and l.delivered and l.created_at>now()-interval '15 minutes') then enabled:=false; end if;
  select coalesce((select s.nickname from circle_friend_settings s where s.owner_id=p_user and s.friend_id=p_actor),p.display_name)
    into actor_name from circle_profiles p where p.user_id=p_actor;
  body:=case when pr.show_names_in_preview then replace(p_named,'{name}',coalesce(actor_name,'Someone')) else p_private end;
  select jsonb_agg(jsonb_build_object('to',t.token,'title',case p_kind when 'invite' then 'New Circle invite 💌' when 'approval' then 'You''re in the Circle 🎉'
             when 'signal' then 'A Little Signal for you 💛' when 'reaction' then 'Someone reacted 😊'
             when 'mood' then 'Circle mood update' when 'family_mood' then 'Family update 🏠' else 'MoodPals' end,'body',body,'sound','default',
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
