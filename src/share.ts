import { Platform } from 'react-native';
import { Rated } from './shoebox';

const money = (n: number) => `$${n.toFixed(2)}`;

/** Plain-text price summary to send to a buyer or show in a shop. */
export function priceSummaryText(rated: Rated[], now: Date = new Date()): string {
  const rows = rated.filter((r) => r.unit != null);
  const lines = rows.slice(0, 40).map((r) => {
    const q = r.item.qty > 1 ? ` x${r.item.qty}` : '';
    return `- ${r.item.card.name} (${r.item.card.set.name} #${r.item.card.number}), ${r.item.condition}${q}: ${money(r.unit as number)} each`;
  });
  const total = rows.reduce((n, r) => n + (r.total ?? 0), 0);
  const unpriced = rated.length - rows.length;
  const date = now.toISOString().slice(0, 10);
  return [
    `My Pokémon cards: about ${money(total)} in total (${rated.reduce((n, r) => n + r.item.qty, 0)} cards).`,
    ...lines,
    rows.length > 40 ? `...and ${rows.length - 40} more kinds of cards.` : '',
    unpriced ? `${unpriced} card kind(s) have no price yet.` : '',
    `Source: TCGplayer Near Mint market prices, lowered for condition by a rule of thumb. Estimates as of ${date}, not sold prices and not an offer.`,
    'Checked with PokéAsset.',
  ].filter(Boolean).join('\n');
}

export function cardSummaryText(name: string, set: string, number: string, condition: string, value: number): string {
  return [
    `${name} (${set} #${number}), ${condition}: about ${money(value)}.`,
    'Source: TCGplayer market price, lowered for condition by a rule of thumb. An estimate, not a sold price and not an offer.',
    'Checked with PokéAsset.',
  ].join('\n');
}

/** Copies text so it can be pasted into a listing or a message. */
export async function copyText(text: string): Promise<boolean> {
  try {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }
  return false;
}

/** Opens the phone's share sheet when there is one, otherwise copies the text. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (Platform.OS === 'web' && nav?.share) {
      await nav.share({ title, text });
      return 'shared';
    }
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') return 'shared'; // the person closed the share sheet
  }
  return 'failed';
}
