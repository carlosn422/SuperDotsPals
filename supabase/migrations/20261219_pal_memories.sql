-- Things the user asked their MoodPal to remember ("remember that…" / "recuérdame que…").
-- The pal brings up one due note at the start of a later call or chat, asks if it still bothers them
-- and how much (0-10), then pal_memory_checked records the answer and schedules the next check-in
-- (about 1 day, then 3 days, then weekly) until they say it's resolved.
create table if not exists public.pal_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  note text not null check (char_length(note) between 1 and 500),
  feeling text check (char_length(feeling) <= 60),
  source text not null default 'call' check (source in ('call','chat')),
  status text not null default 'open' check (status in ('open','better','same','worse','resolved')),
  last_rating smallint check (last_rating between 0 and 10),
  check_count smallint not null default 0,
  created_at timestamptz not null default now(),
  last_checked_at timestamptz,
  next_check_at timestamptz default now() + interval '20 hours'
);
create index if not exists pal_memories_user on public.pal_memories(user_id, created_at desc);
alter table public.pal_memories enable row level security;
drop policy if exists pm_select on public.pal_memories;
create policy pm_select on public.pal_memories for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists pm_insert on public.pal_memories;
create policy pm_insert on public.pal_memories for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists pm_delete on public.pal_memories;
create policy pm_delete on public.pal_memories for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.pal_memories to authenticated;

create or replace function public.pal_memory_checked(p_id uuid, p_status text, p_rating smallint default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('better','same','worse','resolved') then raise exception 'bad status'; end if;
  update public.pal_memories set
    status = p_status,
    last_rating = coalesce(p_rating, last_rating),
    check_count = check_count + 1,
    last_checked_at = now(),
    next_check_at = case when p_status = 'resolved' then null
      when check_count = 0 then now() + interval '3 days'
      else now() + interval '7 days' end
  where id = p_id and user_id = auth.uid()
    and (p_rating is null or p_rating between 0 and 10);
end $$;
revoke all on function public.pal_memory_checked(uuid, text, smallint) from public, anon;
grant execute on function public.pal_memory_checked(uuid, text, smallint) to authenticated;
