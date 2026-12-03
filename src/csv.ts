import { OwnedEntry } from './types';
import { marketPrice } from './api';

const esc = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const CSV_HEADER = ['name', 'set', 'number', 'quantity', 'cost_each', 'condition', 'graded', 'grade', 'bought_on', 'notes'];

export function ownedToCsv(owned: OwnedEntry[]): string {
  const rows = owned.map((o) => [
    o.card.name,
    o.card.set?.name ?? '',
    o.card.number,
    o.qty,
    o.cost,
    o.condition ?? '',
    o.graded ? 'yes' : 'no',
    o.graded ? `${o.company ?? ''} ${o.grade ?? ''}`.trim() : '',
    o.boughtOn ?? '',
    o.notes ?? '',
  ]);
  return [CSV_HEADER, ...rows].map((r) => r.map(esc).join(',')).join('\n');
}

/** Small CSV parser: quotes, escaped quotes, commas/tabs/semicolons, CRLF. */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export type ImportRow = { name: string; set: string; number: string; qty: number; cost: number; condition?: string; graded: boolean; grade?: string; boughtOn?: string; notes?: string };

const ALIASES: Record<string, string[]> = {
  name: ['name', 'card', 'card name', 'product name'],
  set: ['set', 'set name', 'expansion'],
  number: ['number', 'card number', 'no', 'card #', '#'],
  qty: ['quantity', 'qty', 'count', 'copies'],
  cost: ['cost_each', 'cost', 'price paid', 'purchase price', 'paid', 'cost each'],
  condition: ['condition'],
  graded: ['graded'],
  grade: ['grade'],
  boughtOn: ['bought_on', 'date', 'purchase date', 'date acquired'],
  notes: ['notes', 'note'],
};

export function rowsFromCsv(text: string): { rows: ImportRow[]; error?: string } {
  const t = parseCsv(text.replace(/^﻿/, ''));
  if (t.length < 2) return { rows: [], error: 'Paste a table with a header row and at least one card.' };
  const head = t[0].map((h) => h.trim().toLowerCase());
  const col = (k: string) => head.findIndex((h) => ALIASES[k].includes(h));
  const ci = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k)])) as Record<string, number>;
  if (ci.name < 0) return { rows: [], error: 'The first row needs a “name” column (card name).' };
  const get = (r: string[], k: string) => (ci[k] >= 0 ? (r[ci[k]] ?? '').trim() : '');
  const rows: ImportRow[] = [];
  for (const r of t.slice(1)) {
    const name = get(r, 'name');
    if (!name) continue;
    const qty = Math.max(1, Math.round(Number(get(r, 'qty').replace(/[^0-9.]/g, '')) || 1));
    const cost = Number(get(r, 'cost').replace(/[^0-9.]/g, '')) || 0;
    const grade = get(r, 'grade');
    const g = get(r, 'graded').toLowerCase();
    rows.push({
      name,
      set: get(r, 'set'),
      number: get(r, 'number'),
      qty: Math.min(qty, 9999),
      cost,
      condition: get(r, 'condition') || undefined,
      graded: g === 'yes' || g === 'true' || g === '1' || !!grade,
      grade: grade || undefined,
      boughtOn: /^\d{4}-\d{2}-\d{2}$/.test(get(r, 'boughtOn')) ? get(r, 'boughtOn') : undefined,
      notes: get(r, 'notes') || undefined,
    });
  }
  return { rows };
}

export const marketOf = marketPrice;
