import { Shop } from './shops';

/**
 * Optional extra fields a shop entry in src/shops.ts can have:
 *   zip: '48104'        its 5-digit ZIP code
 *   buysCards: true     it buys cards from the public (shown as "Buys cards")
 */
export type NearbyShop = Shop & { zip?: string; buysCards?: boolean };

export const isZip = (z: string | null | undefined) => /^\d{5}$/.test((z ?? '').trim());

/** How many leading digits two ZIP codes share (0 to 5). Nearby ZIP codes usually share the first three. */
export function sharedPrefix(a: string, b: string): number {
  let n = 0;
  while (n < 5 && a[n] === b[n]) n++;
  return n;
}

export type NearbyResult = { shop: NearbyShop; score: number };

/**
 * Shops sorted by how close their ZIP code is to yours. This is a rough guide (shared leading digits),
 * not a distance. Shops with no ZIP come last.
 */
export function nearbyShops(shops: NearbyShop[], zip: string): NearbyResult[] {
  const z = zip.trim();
  if (!isZip(z)) return [];
  return shops
    .map((shop) => ({ shop, score: isZip(shop.zip) ? sharedPrefix(z, (shop.zip as string).trim()) : -1 }))
    .sort((a, b) => b.score - a.score || a.shop.name.localeCompare(b.shop.name));
}

export const closeLabel = (score: number): string => (score >= 4 ? 'Very close to you' : score === 3 ? 'In your area' : '');
