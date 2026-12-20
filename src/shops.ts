/**
 * Partner card shops. Add a shop by copying one entry below, changing its details and saving the file.
 * Each shop gets its own link:  https://YOUR-SITE/?shop=<slug>
 * People who open that link see a "Recommended by <shop>" card on the Home screen (and it is remembered on their device).
 *
 * Rules for an entry:
 *  - slug: lowercase letters, numbers and dashes only, 40 characters at most, different for every shop.
 *  - website: must start with https://
 *  - events: date as YYYY-MM-DD. Past events are hidden automatically.
 *  - Remove `sample: true` from a real shop. Sample shops only show when opened by their own link.
 */
export type ShopEvent = { date: string; title: string };

export type Shop = {
  slug: string;
  name: string;
  city?: string;
  address?: string;
  website?: string;
  blurb?: string;
  events?: ShopEvent[];
  sample?: boolean;
};

export const SITE = 'https://pokeasset-nine.vercel.app';

export const SHOPS: Shop[] = [
  {
    slug: 'example',
    name: 'Example Card Shop',
    city: 'Your City',
    address: '123 Main Street',
    website: 'https://example.com',
    blurb: 'This is a sample shop card. Replace it with a real shop in src/shops.ts.',
    events: [{ date: '2099-01-01', title: 'Sample league night' }],
    sample: true,
  },
];

const SLUG = /^[a-z0-9-]{1,40}$/;

export function findShop(slug: string | null | undefined): Shop | undefined {
  const s = (slug ?? '').trim().toLowerCase();
  if (!SLUG.test(s)) return undefined;
  return SHOPS.find((x) => x.slug === s);
}

export const shopLink = (slug: string) => `${SITE}/?shop=${encodeURIComponent(slug)}`;

/** Upcoming events (today or later), soonest first. `today` is YYYY-MM-DD. */
export function upcomingEvents(shop: Shop, today: string, max = 3): ShopEvent[] {
  return (shop.events ?? [])
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date >= today && e.title.trim())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, max);
}

export const safeWebsite = (url?: string) => (url && /^https:\/\/[^\s]+$/i.test(url) ? url : undefined);

export const mapsLink = (shop: Shop) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([shop.name, shop.address, shop.city].filter(Boolean).join(' '))}`;

/** Shops shown in the "Local shops using PokéAsset" list: real ones only. */
export const partnerShops = () => SHOPS.filter((s) => !s.sample);
