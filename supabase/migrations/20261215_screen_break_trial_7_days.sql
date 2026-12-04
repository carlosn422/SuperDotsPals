-- The shared Family Screen Break / Screen Time & Stress trial is now 7 days (was 14).
comment on table public.screen_break_trials is 'One 7-day trial per account, shared by Family Screen Break and Screen Time & Stress.';

-- Rewrites every trial-length check (entitlement, backdating clamps) in place; CREATE OR REPLACE keeps grants.
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) like '%336 hours%' loop
    execute replace(replace(pg_get_functiondef(f.oid), '336 hours', '168 hours'), 'or 14 days ago', 'or 7 days ago');
  end loop;
end $$;
