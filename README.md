# PokéAsset

Pokémon card portfolio tracker (Collectr-style), built with Expo + React Native + TypeScript so it can ship to the iOS App Store.

## Run it

```bash
npm install
npx expo start        # press i for iOS simulator, or scan the QR with Expo Go
```

## What's in here

| Area | File |
| --- | --- |
| Navigation, tab bar | `App.tsx` |
| Slide-in menu (Catalog / My portfolio / Community / Business) | `src/MenuDrawer.tsx` |
| Colours, radii | `src/theme.ts` |
| Shared UI (header, gradient titles, chips, photo slots) | `src/ui.tsx` |
| Catalog + pricing (pokemontcg.io, TCGplayer market estimates) | `src/api.ts` |
| Local storage + price refresh (collection, wishlist, alerts, history) | `src/store.tsx` |
| Portfolio maths, value chart, entry form | `src/portfolio.ts`, `src/charts.tsx`, `src/EntryForm.tsx` |
| Price source (swap point for Poke Wallet) | `src/prices.ts` |
| Home, Assistant, Scan, Sealed scan, PokéGrade, Price research, Trade analyzer, Marketplace, My cards, Alerts | `src/screens/` |

## Honest status

Working with real data: portfolio value, cost and profit/loss, daily value history, set completion, wishlist with targets, price refresh, catalog search, "most valuable" grids, price research, card detail, add to collection, price alerts (only fire on a stored price), trade analyzer, local marketplace listings, photo capture.

Needs keys on the server (see below): assistant, card scan, sealed scan, PokéGrade, graded prices, history, sealed products.
- **Marketplace, Messages, accounts, payments**: listings are on-device only.
- **Menu pages with no screenshot** (Messages, Live shop, Business dashboard, Suppliers, Moderation): placeholder screens.

## Before the App Store

- Change `ios.bundleIdentifier` in `app.json`.
- Add `icon` and `splash` assets.
- Build with EAS: `npx eas build -p ios`.
- Pricing data comes from pokemontcg.io; check its terms and add your own backend/keys for production.

## Server functions (the `api/` folder) and keys

Keys live in Vercel, never in the app code. Vercel → your project → Settings → Environment Variables:

| Name | What it turns on |
| --- | --- |
| `GEMINI_API_KEY` | AI assistant, card scanner, sealed scanner, PokéGrade photo read (Google Gemini) |
| `POKETRACE_API_KEY` | Sealed product prices and photos from PokeTrace (api.poketrace.com, header X-API-Key). Tried first; free plan is personal use only, Pro ($19.99/mo) allows commercial use |
| `PRICE_API_KEY` | Graded (PSA/CGC/BGS/SGC) prices, price history, sealed products (pokemonpricetracker.com v2 API) |
| `POKEMONTCG_API_KEY` | optional: free key from dev.pokemontcg.io, makes the card catalog faster and less likely to time out |
| `GEMINI_THINKING` | optional: `minimal` or `low` makes Gemini 3 models answer faster |
| `GEMINI_MODEL` | optional, defaults to `gemini-3.8-flash` |
| `SUPABASE_URL` | Accounts + cloud-saved portfolio (Supabase project URL) |
| `SUPABASE_ANON_KEY` | Accounts: the project's public anon / publishable key (never the service_role key) |

After adding or changing a variable, redeploy (Deployments → ⋯ → Redeploy).

If a feature's key is missing the app says so on screen instead of showing made-up numbers.

## Accounts (email + password)
Menu → Account. Powered by Supabase Auth; the app talks to Supabase directly, so passwords never touch this
server. One-time setup: create a free Supabase project, run `supabase/setup.sql` in its SQL Editor, add
`SUPABASE_URL` and `SUPABASE_ANON_KEY` in Vercel, and set Authentication → URL Configuration → Site URL to your
site address. `/api/status` shows `accounts: true` when it is connected. Row-level security keeps each person's
portfolio private.

## Marketplace (Store, My sale staging, My orders, Marketplace ops)
One-time setup after accounts work: in Supabase → SQL Editor, run `supabase/marketplace.sql`. It creates listings,
orders, reports, history tables, a public `listing-photos` bucket, and Row Level Security so people can only change
their own listings and orders. To become an administrator, run this once (with your own email):

    insert into public.admins (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;

Admin powers (Marketplace ops) are enforced by the database, not by hiding buttons.
PokéAsset takes no payments: an order inside the app is a *request* and `payment` is always `not_processed`.
Purchases made on other sites are logged separately and labelled "Bought outside PokéAsset".

## Data health
Menu → Business → Data health runs one tiny live request against Gemini, the price service, the card catalog and
Supabase, and shows what each answered. Use it first whenever something stops loading.

## Sealed prices
Sealed products are listed per set. Prices come from the price service (`PRICE_API_KEY`) through `api/_providers.js`, a list of price providers: another legitimate provider can be added there without touching the screens. Each price shows its source and date, with market price, lowest listing and history kept separate, and a Refresh button. TCGplayer has no public
price API, so products without a price show "No price on file" and a "Check on TCGplayer" search link. Nothing is guessed.

## Theme
The sun/moon button in the header switches dark and light and remembers the choice.

## Making the site public
See the Vercel "Deployment Protection" setting (turn Vercel Authentication off), then submit
`/sitemap.xml` in Google Search Console. If you buy a domain, replace `pokeasset-nine.vercel.app`
in `public/index.html`, `public/robots.txt` and `public/sitemap.xml`.

## Browse
Home → View Pokémon card sets (or Menu → Card sets by era) → pick an era → pick a set → Singles / Sealed tabs. Every row has "+ Add".
Eras are defined in `src/eras.ts`; add a series name there if the catalog introduces a new one.

Sealed products: Menu → Sealed products by set → pick an era → pick a set.

## Shared price cache (update 14)

- Run `supabase/prices.sql` once in the Supabase SQL editor.
- Vercel env vars (server only): `SUPABASE_SERVICE_KEY` (the Supabase secret key), `CRON_SECRET` (any long random text), optional `REFRESH_CREDITS` (credits to use per daily run, default 80).
- `vercel.json` runs `/api/refresh` daily. It saves sealed prices set by set, and after a full pass waits 14 days before the next. Open `/api/refresh?key=<CRON_SECRET>` to run it by hand (add `&force=1` to restart a pass).
- The app reads saved prices first; the Refresh button asks the price service again and saves the result.

## eBay listings (update 15)

Menu → Community → eBay listings (also a button on the Marketplace page). Uses eBay's official Browse API through `api/ebay.js`. Set `EBAY_CLIENT_ID` (App ID) and `EBAY_CLIENT_SECRET` (Cert ID) from the **Production** keyset in Vercel. Each listing opens on eBay; PokéAsset does not handle payment.

## eBay Partner Network (affiliate links)

Set `EXPO_PUBLIC_EPN_CAMPAIGN_ID` in Vercel to your EPN campaign ID (then redeploy: it is read at build time). Every eBay link in the app (search links, eBay listings, sold items) then carries `mkcid=1&mkrid=711-53200-19255-0&campid=…&toolid=10001&mkevt=1`. Without it the links are plain. A disclosure line is shown next to eBay links.

## App Store readiness (update 18)

- **Delete my account** (Account page) calls `api/account.js`, which checks the person's own token and then removes the account with `SUPABASE_SERVICE_KEY`; portfolios, listings, reports and orders go with it through the database's cascade rules, and photos in `listing-photos/<user id>/` are removed.
- **Privacy policy / Terms of use** pages (Menu → About, and Account). Set `EXPO_PUBLIC_CONTACT_EMAIL` in Vercel to show your support email. These are starting texts, not legal advice: have a lawyer review them.
- Empty placeholder menu items (Messages, Live shop, Business dashboard, Suppliers, Moderation) are hidden.

## Deal finder, sell/hold/grade advisor, set planner (update 19)

- **Deal finder** (Menu → Community): `src/deals.ts` filters eBay results (needs the eBay keys) to single, raw, Buy It Now USD listings priced below the card's market price; very low prices get a warning.
- **Sell, hold or grade?** panel at the bottom of every card page: `src/advisor.ts`, plain rules over price history, what you paid and graded prices, with every reason shown.
- **Set planner** (set page → Plan completion): `src/planner.ts`, missing cards cheapest first, running total, budget coverage, main set vs master set.

## App-like features (update 20)
- **Home Screen app (PWA):** `public/manifest.webmanifest`, icons, `public/sw.js` (offline shell; never caches `/api`), install hint (`src/InstallHint.tsx`).
- **Analytics:** anonymous events via `/api/track` into Supabase `analytics_events`.
- **Feedback:** `/api/feedback` into Supabase `feedback`; screen `Send feedback`.
- **Import / export:** CSV, `src/screens/ImportExport.tsx`.
- **Daily limits:** `ASSISTANT_DAILY_LIMIT` (default 40) and `VISION_DAILY_LIMIT` (default 20) per visitor. Needs `supabase/app.sql`; without it limits are simply off.
- Run `supabase/app.sql` once. Not included: push notifications.

## eBay account-deletion notice (update 21)
`api/ebay-deletion.js` answers eBay's verification. Env: EBAY_VERIFICATION_TOKEN, EBAY_DELETION_ENDPOINT (https://pokeasset-nine.vercel.app/api/ebay-deletion).

## eBay tab upgrade (update 22)
- Opens with live listings (Just listed / Auctions ending soon / Graded PSA 10 / Sealed) and a "Best deals right now" row (listings under market price; wishlist cards first; cached 15 min).
- Card page: "On eBay right now" (raw, PSA 10, PSA 9 asking prices). Sealed products: "See eBay listings in app".
- api/ebay.js returns eBay's own affiliate-tracked links when EXPO_PUBLIC_EPN_CAMPAIGN_ID is set.

## Daily price updates (update 23)
- `vercel.json` crons: `/api/refresh-cards` at 10:00 UTC and `/api/refresh` (sealed) at 11:00 UTC. Edit the schedule to change the time (UTC).
- `api/refresh-cards.js` refreshes every card in saved collections/wishlists/alerts into Supabase `card_prices` (run `supabase/daily.sql` once). `api/cardprices.js` serves them; the app reads them first.
- Sealed prices: `REFRESH_EVERY_DAYS` (default 14; set 1 on a paid PokeTrace plan).

## PokéGrade, feedback and Excel (update 31)
- `src/psaModel.ts`: the grading engine. Centering uses PSA's published ratios; corners, edges and surface follow PSA's written standards; the weakest part sets the grade. The photo reader (`api/vision.js`, task `grade`) now only reports what it sees. It does not guess a grade.
- Feedback: floating button on every screen, a Home card, a highlighted menu entry, and a thumbs up/down box under each grade estimate.
- Excel, option 1 (no extra licence): set `FEEDBACK_EXPORT_KEY` in Vercel, then in Excel use Data > Get Data > From Web with `https://pokeasset-nine.vercel.app/api/feedback-export?key=YOURKEY`. Refresh any time.
- Excel, option 2 (needs Power Automate Premium or Zapier/Make): set `EXCEL_WEBHOOK_URL` to the flow's address. Each new message is posted as JSON {received, type, message, contact, screen}.

## Condition, printing and price age (update 32)
- Catalog prices are TCGplayer Near Mint prices. `src/valuePrefs.ts` holds the rule-of-thumb condition factors (estimates, switchable in My cards). Graded copies and your own declared values are never scaled.
- "Price dated" lines show how old the prices behind your totals are; over 7 days is flagged.
- Cards with several printings and no printing chosen show which one they are priced as.

## Update 33
New, all inside existing screens (no new pages):
- **Binders** (My cards): a first-person binder you flip through. Pages are 3×3, 2×2 or 4×3 pockets; tap an empty pocket to add a card, tap a card to zoom. Auto-arrange fills pockets in set and number order. Data: `binders` in the saved state and `place` on each owned entry (`src/binder.ts`, `src/BinderViewer.tsx`).
- **Card show mode** (My cards): offer calculator with a running buy/sell tally for the day (`src/ShowMode.tsx`, `src/showMode.ts`).
- **Grade flips** (Deal finder): raw eBay listings vs graded prices, with editable assumptions (`src/FlipFinder.tsx`, `src/flips.ts`). Runs only when tapped (graded prices have a small daily limit).
- **Rip or hold?** (each set's sealed page): box price vs the expected value of the cards, with editable pull counts (`src/RipOrHold.tsx`, `src/ripHold.ts`). Pull counts are rough guesses.
- **Wishlist targets**: checks eBay for listings at or under each target when the page opens (`src/watch.ts`); quick "10/20/30% under market" chips.
- **Value report** (Import & export): printable estimate of everything you own (`src/report.ts`).
- **Own value + folders**: any card can have its own value (not just graded) and folders (comma separated tags); My cards filters by folder.

## Update 34 (includes everything in update 33)
**Seller tools** is one screen (menu → Marketplace → Seller tools, or the button on My cards) with four sections that open one at a time:
- **Fee & profit calculator**: eBay, TCGplayer, in person or custom. Starting fees are from each marketplace's fee page (Dec 2026); every number is editable. Shows what you keep, the break-even price and the price for a target profit (`src/seller.ts`).
- **Buying a collection**: add cards, see total value, your offer and profit if it resells, and the most to pay for a margin. Can add the cards to your collection with what you paid spread by value.
- **Price tags**: printable sheet by folder, markup and rounding.
- **Sales report**: profit by month, best sales, slow stock (cards held 90+ days with a bought-on date), CSV for an accountant.
Recording a sale (My cards → Edit → Record a sale) now takes optional fees + shipping for the whole sale; realized profit subtracts it.

## Update 35: partner shop cards
- `src/shops.ts` lists partner shops. Copy the example entry, change the details, remove `sample: true`, and commit.
- Each shop's link is `https://YOUR-SITE/?shop=<slug>`. Opening it shows a "Recommended by <shop>" card on Home with the shop's address, upcoming events, website and directions. The device remembers the shop.
- Real (non-sample) shops are also listed on Home under "Local shops using PokéAsset".
- Test it with `https://YOUR-SITE/?shop=example`.

## Update 36: Shoebox mode (the app's new focus)
- New screen `src/screens/Shoebox.tsx`: add the cards from an old box, and get a ranked list with a plan for each (sell, check for grading, sell in a lot, bulk, keep, or no price yet), a total value, eBay-fees-taken-out figures and links to sell.
- Logic is in `src/shoebox.ts` (rules of thumb at the top: grading check from $40 raw in Mint/Near Mint, sell alone from $5, lot from $1). The box is saved on the device by `src/shoeboxStore.ts`; no account is needed.
- Home now leads with "Found old Pokémon cards?" and a Start my box button. Single-card search and the collector tools are still there under it.
- The page title and descriptions in `public/index.html` were updated for the new focus. The Impact verification tags are kept.

## Update 37: five main features, everything else hidden
- The public app now shows five things: **What's in my box?**, **Scan a card**, **Price check** (find a card's value and check if an offer is fair), **Where to sell** (online options and partner shops by ZIP code) and **Worth grading?**. Plus feedback, privacy and terms.
- All other screens stay in the code but are hidden from the menu, tabs and Home. To see them on your own device, open the site once with `?more=1` on the end (for example `https://your-site/?more=1`). `?more=0` hides them again. This only changes what is shown on that device; private data is still protected on the server.
- New files: `src/screens/Check.tsx`, `src/screens/Sell.tsx`, `src/offer.ts` (offer rules and safe-selling tips), `src/nearby.ts` (ZIP matching), `src/features.ts` (the hide/show switch).
- Partner shop entries in `src/shops.ts` can now also have `zip: '48104'` and `buysCards: true`. They show on Where to sell, ordered by how similar their ZIP is to the visitor's.
