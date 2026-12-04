-- The shared Family Screen Break / Screen Time & Stress trial is now 7 days (was 14).
comment on table public.screen_break_trials is 'One 7-day trial per account, shared by Family Screen Break and Screen Time & Stress.';

create or replace function public.screen_break_entitlement_of(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with t as (select st.started_at from public.screen_break_trials st where st.owner_id = p_uid)
  select jsonb_build_object(
    'has_plus', coalesce(public.has_plus(p_uid), false),
    'trial_started_at', (select started_at from t),
    'trial_ends_at', (select started_at + interval '168 hours' from t),
    'trial_available', not exists(select 1 from t),
    'server_now', now(),
    'allowed', coalesce(public.has_plus(p_uid), false)
      or not exists(select 1 from t)
      or exists(select 1 from t where started_at + interval '168 hours' > now())
  )
$$;
revoke all on function public.screen_break_entitlement_of(uuid) from public, anon, authenticated;
grant execute on function public.screen_break_entitlement_of(uuid) to service_role;
