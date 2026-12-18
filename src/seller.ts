import { OwnedEntry, SaleEntry } from './types';

/* ---------------- fees and profit ---------------- */

export type Platform = {
  id: string;
  label: string;
  /** percent of the sale taken as commission */
  commissionPct: number;
  commissionCap: number | null;
  /** whether the shipping you charge the buyer is part of what commission is taken on */
  commissionOnShipping: boolean;
  /** payment processing percent, taken on items + shipping */
  processingPct: number;
  /** fixed fee per order: low up to the threshold, high above it */
  fixedLow: number;
  fixedHigh: number;
  fixedThreshold: number;
  note: string;
};

/**
 * Starting values from each marketplace's own fee page (read Dec 2026). They change, and your account may differ
 * (TCGplayer Pro and Direct pay a lower commission), so every number is editable in the app.
 */
export const PLATFORMS: Platform[] = [
  {
    id: 'ebay', label: 'eBay', commissionPct: 13.25, commissionCap: null, commissionOnShipping: true, processingPct: 0,
    fixedLow: 0.3, fixedHigh: 0.4, fixedThreshold: 10,
    note: 'eBay trading cards: 13.25% of the sale including shipping you charge (on the part up to $7,500), plus $0.30 per order up to $10 or $0.40 over $10. eBay also takes its fee on sales tax, which is left out here, so the fee shows a little low.',
  },
  {
    id: 'tcg', label: 'TCGplayer', commissionPct: 10.75, commissionCap: 75, commissionOnShipping: false, processingPct: 2.5,
    fixedLow: 0.3, fixedHigh: 0.3, fixedThreshold: 0,
    note: 'TCGplayer levels 1 to 4: 10.75% commission on the items (capped at $75 per product), plus 2.5% + $0.30 payment fee on items and shipping. Pro and Direct accounts pay less.',
  },
  {
    id: 'person', label: 'In person', commissionPct: 0, commissionCap: null, commissionOnShipping: false, processingPct: 0,
    fixedLow: 0, fixedHigh: 0, fixedThreshold: 0,
    note: 'Cash or a free payment app. If you take cards, set a payment percent under Custom.',
  },
  {
    id: 'custom', label: 'Custom', commissionPct: 10, commissionCap: null, commissionOnShipping: false, processingPct: 0,
    fixedLow: 0, fixedHigh: 0, fixedThreshold: 0,
    note: 'Type your own commission and payment percentages, for Whatnot, Facebook, your own shop or anywhere else.',
  },
];

export type FeeParts = { commission: number; processing: number; fixed: number; total: number };

export function feesFor(p: Platform, price: number, shipCharged: number): FeeParts {
  const items = Math.max(0, price);
  const ship = Math.max(0, shipCharged);
  let commission = ((items + (p.commissionOnShipping ? ship : 0)) * p.commissionPct) / 100;
  if (p.commissionCap != null) commission = Math.min(commission, p.commissionCap);
  const order = items + ship;
  const processing = (order * p.processingPct) / 100;
  const fixed = items <= 0 ? 0 : order > p.fixedThreshold ? p.fixedHigh : p.fixedLow;
  return { commission, processing, fixed, total: commission + processing + fixed };
}

export type SaleInput = { price: number; shipCharged: number; shipCost: number; supplies: number; cost: number };

export function profitFor(p: Platform, i: SaleInput) {
  const fees = feesFor(p, i.price, i.shipCharged);
  const revenue = i.price + i.shipCharged;
  const net = revenue - fees.total - i.shipCost - i.supplies - i.cost;
  return { fees, revenue, net, onCost: i.cost > 0 ? (net / i.cost) * 100 : null, onSale: revenue > 0 ? (net / revenue) * 100 : null };
}

/** The lowest item price (to the cent) that earns at least `target` profit. Null if no price can. */
export function priceForProfit(p: Platform, i: Omit<SaleInput, 'price'>, target = 0): number | null {
  const f = (price: number) => profitFor(p, { ...i, price }).net - target;
  let lo = 0;
  let hi = 100000;
  if (f(hi) < 0) return null;
  for (let k = 0; k < 70; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) >= 0) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100 - 1e-6) / 100;
}

/* ---------------- buying a collection ---------------- */

export type BulkLine = { market: number | null; qty: number; factor: number };

export function bulkEval(o: { lines: BulkLine[]; extra: number; offerPct: number; resellPct: number; feePct: number }) {
  let total = 0;
  let unpriced = 0;
  for (const l of o.lines) {
    if (l.market == null) unpriced += l.qty;
    else total += l.market * l.factor * l.qty;
  }
  total += Math.max(0, o.extra);
  const offer = (total * o.offerPct) / 100;
  const resale = (total * o.resellPct) / 100;
  const net = resale * (1 - Math.min(100, Math.max(0, o.feePct)) / 100);
  return { total, unpriced, offer, resale, net, profit: net - offer, onOffer: offer > 0 ? ((net - offer) / offer) * 100 : null };
}

/** The most you can pay and still make this much profit on what you paid, selling for `net` in total. */
export const maxOffer = (net: number, marginPct: number) => (net > 0 ? net / (1 + marginPct / 100) : 0);

/** Spreads what you paid over the priced cards by their value. Returns the cost per copy for each line (0 where there is no price). */
export function allocateCost(lines: BulkLine[], paid: number): number[] {
  const weight = lines.map((l) => (l.market == null ? 0 : l.market * l.factor * l.qty));
  const sum = weight.reduce((a, b) => a + b, 0);
  return lines.map((l, i) => (sum > 0 && l.qty > 0 ? (paid * (weight[i] / sum)) / l.qty : 0));
}

/* ---------------- price tags ---------------- */

export const roundTo = (x: number, step: number) => (step > 0 ? Math.round(x / step) * step : Math.round(x * 100) / 100);

export type Tag = { name: string; sub: string; cond: string; price: number; qty: number };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** A printable sheet of price tags, three across, with cut lines. */
export function buildTagsHtml(tags: Tag[]): string {
  const cells = tags
    .map(
      (t) =>
        `<div class="tag"><div class="n">${esc(t.name)}</div><div class="s">${esc(t.sub)}</div><div class="c">${esc(t.cond)}${t.qty > 1 ? ` · ×${t.qty}` : ''}</div><div class="p">$${t.price.toFixed(2)}</div></div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Price tags</title><style>
body{font-family:-apple-system,Segoe UI,Arial,sans-serif;margin:12mm;color:#111}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0}
.tag{border:1px dashed #888;padding:8px 10px;height:30mm;box-sizing:border-box;page-break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between}
.n{font-weight:700;font-size:13px;line-height:1.15;overflow:hidden;max-height:2.3em}.s{font-size:10px;color:#444}.c{font-size:10px;color:#444}.p{font-size:22px;font-weight:800;text-align:right}
@media print{body{margin:8mm}}
</style></head><body><div class="grid">${cells || '<p>No cards to print.</p>'}</div></body></html>`;
}

/* ---------------- sales report ---------------- */

export const saleProfit = (s: SaleEntry) => (s.price - s.cost) * s.qty - (s.fees ?? 0);

export function salesReport(sales: SaleEntry[]) {
  let revenue = 0;
  let cost = 0;
  let fees = 0;
  const months = new Map<string, { month: string; revenue: number; profit: number; count: number }>();
  for (const s of sales) {
    revenue += s.price * s.qty;
    cost += s.cost * s.qty;
    fees += s.fees ?? 0;
    const month = String(s.date).slice(0, 7);
    const m = months.get(month) ?? { month, revenue: 0, profit: 0, count: 0 };
    m.revenue += s.price * s.qty;
    m.profit += saleProfit(s);
    m.count += s.qty;
    months.set(month, m);
  }
  return {
    count: sales.reduce((n, s) => n + s.qty, 0),
    revenue,
    cost,
    fees,
    profit: revenue - cost - fees,
    months: [...months.values()].sort((a, b) => (a.month < b.month ? 1 : -1)),
    best: [...sales].sort((a, b) => saleProfit(b) - saleProfit(a)).slice(0, 5),
  };
}

const csvCell = (v: unknown) => {
  let s = String(v ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per sale for an accountant: date, item, quantities, money in and out, profit. */
export function salesCsv(sales: SaleEntry[]): string {
  const head = ['date', 'type', 'item', 'set', 'quantity', 'sold_each', 'paid_each', 'fees_and_shipping_total', 'revenue', 'profit'];
  const rows = [...sales]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) =>
      [s.date, s.kind, s.name, s.setName ?? '', s.qty, s.price.toFixed(2), s.cost.toFixed(2), (s.fees ?? 0).toFixed(2), (s.price * s.qty).toFixed(2), saleProfit(s).toFixed(2)].map(csvCell).join(','),
    );
  return [head.join(','), ...rows].join('\n');
}

/** Cards you bought a while ago and still own, oldest first. Only entries with a bought-on date can be counted. */
export function heldLongest(owned: OwnedEntry[], minDays = 90, now: number = Date.now()) {
  return owned
    .map((e) => ({ e, days: e.boughtOn ? Math.floor((now - new Date(`${e.boughtOn}T00:00:00`).getTime()) / 86400000) : NaN }))
    .filter((x) => !isNaN(x.days) && x.days >= minDays)
    .sort((a, b) => b.days - a.days)
    .slice(0, 8);
}
