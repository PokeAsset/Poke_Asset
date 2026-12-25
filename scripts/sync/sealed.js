// Placeholder for sealed products (booster boxes, Elite Trainer Boxes). TCGdex does not track them.
// To add a source later: write an adapter that returns this shape and register it below. The tables
// sealed_products and sealed_price_history already exist (see supabase/price-sync-schema.sql).
//
//   interface SealedAdapter {
//     name: string;                                   // e.g. 'pricecharting'
//     list(): Promise<{ id: string; name: string; setName?: string; productType?: string; releaseYear?: number }[]>;
//     price(id: string): Promise<{ market: number | null; low: number | null; high: number | null; currency: string } | null>;
//   }
'use strict';

const adapters = []; // add your adapter here when you have a source, for example: adapters.push(require('./sealed-pricecharting'));

async function syncSealed(/* ctx */) {
  if (!adapters.length) return { skipped: true, reason: 'no sealed-product source plugged in yet' };
  throw new Error('Sealed sync is not implemented yet.'); // fill in when the first adapter exists
}

module.exports = { adapters, syncSealed };
