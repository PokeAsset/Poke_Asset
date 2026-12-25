// Pure helpers for reading a card from text the phone's text reader found (no AI). Update 48.
import { Card } from './types';

export type Collector = { number: string; total: string };

/** Finds collector numbers like 025/165, 13/108, TG05/TG30 or SV045/SV122 in messy text. */
export function parseCollector(text: string): Collector[] {
  const out: Collector[] = [];
  const seen = new Set<string>();
  const add = (number: string, total: string) => {
    const n = number.replace(/^([A-Z]*)0+(?=\d)/, '$1');
    const nd = Number(n.replace(/\D/g, ''));
    const td = Number(total.replace(/\D/g, ''));
    if (!isFinite(nd) || !isFinite(td) || nd < 1 || nd > 400 || td < 10 || td > 400) return;
    const key = `${n}/${td}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ number: n, total: String(td) });
  };
  const t = text.replace(/[|\\]/g, '/').replace(/\u2044|\u2215/g, '/');
  let m: RegExpExecArray | null;
  const plain = /(^|[^\d/])(\d{1,3})\s*\/\s*(\d{2,3})(?![\d/])/g; // no lookbehind: older iPhones do not support it
  while ((m = plain.exec(t))) add(m[2], m[3]);
  const lettered = /\b([A-Z]{1,4}\d{1,3})\s*\/\s*([A-Z]{1,4}\d{1,3})\b/g;
  while ((m = lettered.exec(t))) add(m[1], m[2]);
  return out;
}

const ENGLISH_WORDS = /\b(weakness|resistance|retreat)\b/i;
const FOREIGN_WORDS = /(faiblesse|r[ée]sistance|retraite|schw[äa]che|r[üu]ckzug|debilidad|retirada|debolezza|ritirata|fraqueza|recuo|\bPV\b|\bKP\b|\bPS\b)/i;
/** The on-device reader only knows English. If the text has other scripts or other languages' card words, hand the card to the AI. */
export function looksNonEnglish(text: string): boolean {
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text)) return true; // Japanese, Chinese, Korean
  return FOREIGN_WORDS.test(text) && !ENGLISH_WORDS.test(text);
}

const norm = (s: string) => s.toLowerCase().replace(/é/g, 'e').replace(/[^a-z0-9]/g, '');

/** Does `needle` appear in `hay`, allowing about one wrong letter per five (text readers slip). */
export function containsFuzzy(hay: string, needle: string): boolean {
  const h = norm(hay);
  const n = norm(needle);
  if (n.length < 3) return false;
  if (h.includes(n)) return true;
  const allow = Math.floor(n.length / 5);
  if (allow === 0) return false;
  // approximate substring match (Sellers): the first row is all zeros so a match can start anywhere
  let prev = new Array(n.length + 1).fill(0).map((_, i) => i);
  for (let j = 1; j <= h.length; j++) {
    const cur = [0];
    for (let i = 1; i <= n.length; i++) {
      cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (n[i - 1] === h[j - 1] ? 0 : 1));
    }
    if (cur[n.length] <= allow) return true;
    prev = cur;
  }
  return false;
}

const SUFFIX = /\s+(ex|gx|vmax|vstar|v|break|lv\.?\s*x|prime|star)$/i;

/** Candidates whose printed name shows up in the text. Names must agree with the number or the card is not trusted. */
export function pickByName(cands: Card[], text: string): Card[] {
  return cands.filter((c) => {
    const full = c.name;
    const base = full.replace(SUFFIX, '');
    return containsFuzzy(text, full) || (norm(base).length >= 4 && containsFuzzy(text, base));
  });
}
