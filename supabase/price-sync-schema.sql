-- PokéAsset overnight price sync: run this ONCE in Supabase (SQL Editor > New query > paste > Run).
-- Row Level Security is on with no public policies, so only the server (secret key) can read or write these tables.

create table if not exists sync_sets (
  id           text primary key,            -- TCGdex set id, e.g. base1
  name         text,
  release_date date,
  release_year int,
  card_count   int,
  seeded_at    timestamptz,                 -- when this set's card list was copied in
  updated_at   timestamptz default now()
);

create table if not exists sync_cards (
  id             text primary key,          -- TCGdex card id, e.g. base1-4
  set_id         text references sync_sets(id) on delete cascade,
  local_id       text,                      -- collector number as printed
  name           text,
  set_name       text,
  release_year   int,
  last_synced_at timestamptz,               -- null = never synced; oldest goes first
  last_status    text,                      -- ok | not_found | error
  fail_count     int default 0
);
create index if not exists sync_cards_queue on sync_cards (release_year, last_synced_at nulls first);
create index if not exists sync_cards_lookup on sync_cards (lower(name), local_id);

-- the latest prices for each card (one row per card, replaced on every sync)
create table if not exists card_prices (
  card_id          text primary key references sync_cards(id) on delete cascade,
  tcgplayer        jsonb,                   -- { finish: { marketPrice, lowPrice, midPrice, highPrice, directLowPrice } }  (USD)
  cardmarket       jsonb,                   -- every numeric Cardmarket field, e.g. avg, trend, avg1, avg7, avg30, avg1-holo ...  (EUR)
  tcgplayer_market numeric,                 -- the best single USD market price across finishes
  cm_avg1 numeric, cm_avg7 numeric, cm_avg30 numeric,
  cm_avg1_holo numeric, cm_avg7_holo numeric, cm_avg30_holo numeric,
  cm_trend numeric,
  source_updated   text,
  synced_at        timestamptz default now()
);

-- a new row every sync, so long-term chart history builds up over time
create table if not exists price_history (
  id               bigserial primary key,
  card_id          text not null references sync_cards(id) on delete cascade,
  captured_at      timestamptz not null default now(),
  tcgplayer_market numeric,
  tcgplayer        jsonb,
  cm_avg1 numeric, cm_avg7 numeric, cm_avg30 numeric, cm_trend numeric,
  cm_avg1_holo numeric, cm_avg7_holo numeric, cm_avg30_holo numeric
);
create index if not exists price_history_card on price_history (card_id, captured_at desc);

-- sealed products (booster boxes, ETBs): TCGdex does not track them. These tables are ready for a second source later.
create table if not exists sealed_products (
  id             text primary key,          -- the id from whichever source you plug in
  source         text not null,
  name           text,
  set_name       text,
  product_type   text,
  release_year   int,
  last_synced_at timestamptz
);
create table if not exists sealed_price_history (
  id          bigserial primary key,
  product_id  text not null references sealed_products(id) on delete cascade,
  captured_at timestamptz not null default now(),
  market      numeric,
  low         numeric,
  high        numeric,
  currency    text default 'USD'
);

alter table sync_sets            enable row level security;
alter table sync_cards           enable row level security;
alter table card_prices          enable row level security;
alter table price_history        enable row level security;
alter table sealed_products      enable row level security;
alter table sealed_price_history enable row level security;
