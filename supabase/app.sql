-- PokéAsset "real app" tables: feedback, anonymous analytics, daily usage limits.
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- RLS is on with NO policies: nobody can read or write from the browser. Only your server (secret key) can.

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null default 'idea' check (kind in ('bug','idea','praise','other')),
  message text not null check (char_length(message) between 3 and 2000),
  contact text check (char_length(contact) <= 200),
  page text
);
alter table public.feedback enable row level security;

create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  anon_id text not null,
  name text not null check (char_length(name) <= 60),
  screen text
);
alter table public.analytics_events enable row level security;
create index if not exists analytics_events_created on public.analytics_events (created_at desc);

create table if not exists public.usage_counts (
  day date not null,
  who text not null,
  kind text not null,
  n int not null default 0,
  primary key (day, who, kind)
);
alter table public.usage_counts enable row level security;

-- Adds 1 to today's counter and returns the new total.
create or replace function public.bump_usage(p_who text, p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare total int;
begin
  insert into public.usage_counts (day, who, kind, n) values (current_date, p_who, p_kind, 1)
  on conflict (day, who, kind) do update set n = public.usage_counts.n + 1
  returning n into total;
  return total;
end $$;
revoke all on function public.bump_usage(text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
