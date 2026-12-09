-- Staged, not applied. Generate a timestamped migration using the project's Supabase CLI
-- and validate on a local/development database before deploying to production.
begin;

alter table public.circle_signals add column if not exists message text;
alter table public.circle_reactions add column if not exists message text;

alter table public.circle_signals drop constraint if exists circle_signals_message_length;
alter table public.circle_signals add constraint circle_signals_message_length
 check (message is null or (char_length(btrim(message)) between 1 and 200));
alter table public.circle_reactions drop constraint if exists circle_reactions_message_length;
alter table public.circle_reactions add constraint circle_reactions_message_length
 check (message is null or (char_length(btrim(message)) between 1 and 200));

-- Preserve existing reaction RLS. Additional defense: text is only for accepted
-- friends who are not linked family profiles. No new tables are exposed to clients.
create schema if not exists circle_private;
revoke all on schema circle_private from public, anon, authenticated;

create or replace function circle_private.check_reaction_message()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
 if new.message is null then return new; end if;
 if tg_op='UPDATE' then
  if new.message is not distinct from old.message
     and new.shared_mood_id=old.shared_mood_id and new.reactor_id=old.reactor_id then
   return new;
  end if;
 end if;
 select m.owner_id into owner from public.circle_shared_moods m where m.id=new.shared_mood_id;
 if auth.uid() is null or auth.uid()<>new.reactor_id or owner is null
    or not coalesce(public.circle_are_friends(new.reactor_id,owner),false)
    or exists(select 1 from public.family_profiles f where f.profile_user_id in (new.reactor_id,owner)) then
  raise exception 'Messages are only available between approved friends';
 end if;
 new.message:=btrim(new.message);
 return new;
end;
$$;
revoke all on function circle_private.check_reaction_message() from public, anon, authenticated;
drop trigger if exists circle_check_reaction_message on public.circle_reactions;
create trigger circle_check_reaction_message before insert or update of message,shared_mood_id,reactor_id
 on public.circle_reactions for each row execute function circle_private.check_reaction_message();

-- Keep the original two-argument circle_send_signal RPC for older iOS/watch clients.
-- This separate endpoint is required because existing signal inserts run through a
-- privileged RPC and are not permitted as direct client inserts.
create or replace function public.circle_send_signal_with_message(p_recipient uuid,p_signal text,p_message text)
returns integer language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); msg text:=btrim(p_message);
begin
 if me is null then raise exception 'Sign in required'; end if;
 if p_recipient is null or p_recipient=me or msg is null or char_length(msg) not between 1 and 200 then
  raise exception 'A message must contain 1 to 200 characters';
 end if;
 if not exists(select 1 from public.circle_signal_info(p_signal)) then raise exception 'Invalid signal'; end if;
 if not coalesce(public.circle_are_friends(me,p_recipient),false)
    or exists(select 1 from public.family_profiles f where f.profile_user_id in (me,p_recipient)) then
  return 0;
 end if;
 -- Match the original signal limits and reuse its rate-event accounting.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text,0));
 if (select count(*) from public.circle_signals where sender_id=me and recipient_id=p_recipient and sent_at>now()-interval '1 hour')>=3 then return 0; end if;
 if public.circle_rate_limited('signal',30,interval '1 day') then return 0; end if;
 insert into public.circle_signals(sender_id,recipient_id,signal,message) values(me,p_recipient,p_signal,msg);
 insert into public.circle_rate_events(user_id,kind) values(me,'signal');
 return 1;
end;
$$;
revoke all on function public.circle_send_signal_with_message(uuid,text,text) from public, anon, authenticated;
grant execute on function public.circle_send_signal_with_message(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
