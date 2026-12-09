-- Staged, not applied. Generate a timestamped migration using the project's Supabase CLI
-- and validate on a local/development database before deploying to production.
begin;

alter table public.circle_signals add column if not exists message text;

alter table public.circle_signals drop constraint if exists circle_signals_message_length;
alter table public.circle_signals add constraint circle_signals_message_length
 check (message is null or (char_length(btrim(message)) between 1 and 200));
-- Preserve previously sent messages up to 200 characters. Enforce 50 on new
-- messages and message edits, without blocking seen_at updates on older rows.
CREATE OR REPLACE FUNCTION public.circle_validate_signal_message()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.message IS NOT DISTINCT FROM OLD.message THEN RETURN NEW; END IF;
 END IF;
 IF NEW.message IS NOT NULL AND char_length(btrim(NEW.message)) NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'A message must contain 1 to 50 characters';
 END IF;
 RETURN NEW;
END;
$;
REVOKE ALL ON FUNCTION public.circle_validate_signal_message() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS circle_validate_signal_message ON public.circle_signals;
CREATE TRIGGER circle_validate_signal_message BEFORE INSERT OR UPDATE OF message
 ON public.circle_signals FOR EACH ROW EXECUTE FUNCTION public.circle_validate_signal_message();

-- Keep the original two-argument circle_send_signal RPC for older iOS/watch clients.
-- This separate endpoint is required because existing signal inserts run through a
-- privileged RPC and are not permitted as direct client inserts.
create or replace function public.circle_send_signal_with_message(p_recipient uuid,p_signal text,p_message text)
returns integer language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); msg text:=btrim(p_message);
begin
 if me is null then raise exception 'Sign in required'; end if;
 if p_recipient is null or p_recipient=me or msg is null or char_length(msg) not between 1 and 50 then
  raise exception 'A message must contain 1 to 50 characters';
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
