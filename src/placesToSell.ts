/**
 * "Places to Sell": what a person would keep at each place, from the card's market price.
 * Rules are the ones the app uses, shown to people as estimates (fees change; their own account may differ).
 */
export type PlaceId = 'tcg' | 'ebay' | 'shop';
export type Place = {
  id: PlaceId;
  name: string;
  net: number;
  /** price minus net, as a percent of the price */
  cutPct: number;
  fees: number;
  shipping: number;
  line: string;
  speed: string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** $1.25 for a plain white envelope under $20, $4.50 for a tracked bubble mailer from $20. */
export const shippingFor = (price: number) => (price < 20 ? 1.25 : 4.5);
export const SHOP_RATE = 0.6;
export const TCG_FEE = 0.1075;
export const EBAY_FEE = 0.1325;
export const FLAT_FEE = 0.3;

export function placesToSell(price: number): Place[] | null {
  if (!(price > 0) || !isFinite(price)) return null;
  const ship = shippingFor(price);
  const mk = (id: PlaceId, name: string, pctFee: number, speed: string): Place => {
    const fees = r2(price * pctFee + FLAT_FEE);
    const net = Math.max(0, r2(price - fees - ship));
    const cutPct = Math.round(((price - net) / price) * 100);
    return { id, name, net, cutPct, fees, shipping: ship, line: `Est. after ~${cutPct}% fees & shipping`, speed };
  };
  const shopNet = r2(price * SHOP_RATE);
  const places: Place[] = [
    mk('tcg', 'TCGplayer Marketplace', TCG_FEE, '~3-7 days to sell'),
    mk('ebay', 'eBay', EBAY_FEE, '~2-5 days to sell'),
    { id: 'shop', name: 'Local Card Shop (Est. Buy List)', net: shopNet, cutPct: 40, fees: 0, shipping: 0, line: 'Instant cash (~60% of market, 0 fees)', speed: 'Same day' },
  ];
  return places.sort((a, b) => b.net - a.net);
}

export type Guide = { steps: string[]; expect: string[]; cta: string; note?: string };

export function guideFor(id: PlaceId, condition: string): Guide {
  const photos = 'Take clear photos of the front and back on a dark, plain surface in good light. Show any corner wear, scratches or whitening up close.';
  const pack = 'Pack it safely: put the card in a penny sleeve, then a rigid top loader, then a team bag. Add cardboard on both sides in the envelope or mailer.';
  if (id === 'tcg') {
    return {
      cta: 'Open TCGplayer',
      note: 'Note: Online marketplaces may issue a 1099-K if annual sales exceed IRS/state tax thresholds.',
      steps: [
        'Create a free seller account on TCGplayer and finish the seller setup.',
        `Find your exact card (same set and number) and add it to your inventory as "${condition}". Match the printing, such as holo or reverse holo.`,
        photos,
        'Set your price near the current market price. Check the lowest listings first so you are not far above them.',
        pack,
        'When it sells, ship it within the seller deadline and add the tracking number.',
      ],
      expect: [
        'Cards often take several days to sell, longer if your price is above the lowest listing.',
        'Your money is usually held until the order is delivered or the buyer window ends, then paid out to your bank. This can take a week or more.',
        'Always ship with tracking for anything worth $20 or more. Never ship before the order shows in your seller account.',
      ],
    };
  }
  if (id === 'ebay') {
    return {
      cta: 'Search Sold Listings on eBay',
      note: 'Note: Online marketplaces may issue a 1099-K if annual sales exceed IRS/state tax thresholds.',
      steps: [
        'Tap the button below to see what your card actually sold for, not what people are asking.',
        `List it as "${condition}" in the Trading Card Singles category and say the exact set, number and printing in the title.`,
        photos,
        'Choose Buy It Now at a price close to recent sold prices, or a 7-day auction for a rare card.',
        pack,
        'Ship within your handling time with tracking, and keep the receipt.',
      ],
      expect: [
        'Sales often come within a few days if the price matches recent sold listings.',
        'eBay usually pays out to your bank a few days after the sale, once the payment clears. New sellers can be held longer.',
        'Tracking protects you in a "never arrived" dispute. For cards worth $20 or more, use tracked shipping and keep the proof of delivery.',
      ],
    };
  }
  return {
    cta: 'Find card shops near me',
    steps: [
      'Look up your card price on this screen and screenshot it, so you know the real number before you walk in.',
      'Call or message 2 or 3 local card shops and ask if they buy singles and what percent of market they pay.',
      `Bring the card in a sleeve and top loader, and be honest about its condition ("${condition}").`,
      'Ask for both cash and store credit offers. Credit is usually higher but only works in that shop.',
      'Compare the offer with the net amounts above. You can say no and try another shop.',
    ],
    expect: [
      'Typical shop cash rate: 50% to 65% of market value. Shops need room to resell.',
      'You are paid on the spot, with no fees, shipping or waiting.',
      'Meet in the shop, not in a parking lot. Count the cash before you hand over the card.',
    ],
  };
}

/** The same ranking for a whole box: each card sold on its own, summed. The shop pays 60% of the box total. */
export function boxPlaces(rows: { unit: number; qty: number }[]): { places: Place[]; market: number } | null {
  const rs = rows.filter((r) => r.unit > 0 && r.qty > 0 && isFinite(r.unit));
  if (!rs.length) return null;
  const market = r2(rs.reduce((n, r) => n + r.unit * r.qty, 0));
  const sum = (id: PlaceId) => {
    let net = 0;
    let fees = 0;
    let ship = 0;
    for (const r of rs) {
      const p = placesToSell(r.unit)!.find((x) => x.id === id)!;
      net += p.net * r.qty;
      fees += p.fees * r.qty;
      ship += p.shipping * r.qty;
    }
    return { net: r2(net), fees: r2(fees), ship: r2(ship) };
  };
  const mk = (id: PlaceId, name: string, speed: string): Place => {
    const t = sum(id);
    const cutPct = Math.round(((market - t.net) / market) * 100);
    return { id, name, net: t.net, cutPct, fees: t.fees, shipping: t.ship, line: `Est. after ~${cutPct}% fees & shipping, one card at a time`, speed };
  };
  const shopNet = r2(market * SHOP_RATE);
  const places: Place[] = [
    mk('tcg', 'TCGplayer Marketplace', 'sells over days to weeks'),
    mk('ebay', 'eBay', 'sells over days to weeks'),
    { id: 'shop', name: 'Local Card Shop (Est. Buy List)', net: shopNet, cutPct: 40, fees: 0, shipping: 0, line: 'Instant cash (~60% of market, 0 fees)', speed: 'Same day' },
  ];
  return { places: places.sort((a, b) => b.net - a.net), market };
}
