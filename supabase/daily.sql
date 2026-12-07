-- PokéAsset daily card-price cache. Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Holds the latest copy of every card that is in anyone's collection, wishlist or alerts, refreshed once a day.

create table if not exists public.card_prices (
  id text primary key,
  data jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.card_prices enable row level security;
drop policy if exists "anyone reads card prices" on public.card_prices;
create policy "anyone reads card prices" on public.card_prices for select to anon, authenticated using (true);
grant select on public.card_prices to anon, authenticated;
grant all on public.card_prices to service_role;
notify pgrst, 'reload schema';
