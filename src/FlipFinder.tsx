import React, { useMemo, useState } from 'react';
import { Image, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { colors, radius } from './theme';
import { Btn, Chip, Loading, Panel } from './ui';
import { featuredCards, formatMoney, marketPrice } from './api';
import { EbayItem, epnLink, fetchGraded, searchEbay } from './server';
import { lowestFor } from './deals';
import { FlipResult, GRADING_COST_DEFAULT, SELL_FEE_DEFAULT, flipMath, oddsForTen } from './flips';
import { useStore } from './store';
import { Card } from './types';

type Raw = { card: Card; market: number; psa10: number; psa9: number | null; psa8: number | null; listing: { item: EbayItem; total: number } };

const TTL = 30 * 60 * 1000;
let cache: { at: number; key: string; rows: Raw[]; note: string } | null = null;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const num = (s: string, d: number) => (s.trim() !== '' && !isNaN(Number(s)) && Number(s) >= 0 ? Number(s) : d);

/**
 * Grade flips: raw eBay cards that could be worth more once graded.
 * It reads graded prices (PokeTrace) and live raw listings (eBay) for a few cards, then does the maths here.
 * Scanning is a button, not automatic, because the graded-price service has a small daily limit.
 */
export default function FlipFinder() {
  const { wishlist } = useStore();
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState<Raw[]>(cache && Date.now() - cache.at < TTL ? cache.rows : []);
  const [note, setNote] = useState(cache && Date.now() - cache.at < TTL ? cache.note : '');
  const [ran, setRan] = useState(!!cache && Date.now() - cache.at < TTL);
  const [chance, setChance] = useState(35);
  const [cost, setCost] = useState(String(GRADING_COST_DEFAULT));
  const [fee, setFee] = useState(String(SELL_FEE_DEFAULT));

  const scan = async () => {
    setBusy(true);
    setNote('');
    const out: Raw[] = [];
    let message = '';
    try {
      const featured = await featuredCards().catch(() => [] as Card[]);
      const seen = new Set<string>();
      const pool = [...wishlist.map((w) => w.card), ...featured]
        .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
        .filter((c) => (marketPrice(c) ?? 0) >= 10)
        .slice(0, 5);
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        const market = marketPrice(c) as number;
        try {
          const g = await fetchGraded(c);
          const psa10 = g?.values?.['PSA 10']?.price ?? null;
          if (!g || psa10 == null) continue;
          const r = await searchEbay(`${c.name} ${String(c.number ?? '').split('/')[0]}`.trim(), 'best', 'cards', 0, { buy: 'bin', limit: 30 });
          // skip anything under 40% of market: nearly always another card, a lot or a scam
          const listings = lowestFor(r.items, c, 'raw').filter((x) => x.total >= market * 0.4).slice(0, 3);
          for (const listing of listings) {
            out.push({ card: c, market, psa10, psa9: g.values['PSA 9']?.price ?? null, psa8: g.values['PSA 8']?.price ?? null, listing });
          }
        } catch (e: any) {
          if (i === 0) throw e;
        }
        if (i < pool.length - 1) await wait(500);
      }
      message = out.length === 0 ? 'No raw listings with graded prices found right now.' : '';
    } catch (e: any) {
      message = e?.notConfigured ? 'Graded prices or eBay listings are not switched on for this app yet.' : e?.message ?? 'The scan failed. Try again later.';
    } finally {
      cache = { at: Date.now(), key: '', rows: out, note: message };
      setRaw(out);
      setNote(message);
      setRan(true);
      setBusy(false);
    }
  };

  const rows = useMemo(() => {
    const odds = oddsForTen(chance / 100);
    return raw
      .map((r) => ({
        r,
        f: flipMath({ buy: r.listing.total, raw: r.market, psa10: r.psa10, psa9: r.psa9, psa8: r.psa8, odds, gradingCost: num(cost, GRADING_COST_DEFAULT), sellFeePct: num(fee, SELL_FEE_DEFAULT) }) as FlipResult,
      }))
      .filter((x) => x.f.ok)
      .sort((a, b) => b.f.profit - a.f.profit)
      .slice(0, 8);
  }, [raw, chance, cost, fee]);

  const field = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, color: colors.text, width: 84 } as const;
  return (
    <Panel style={{ gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>Grade flips</Text>
      <Text style={{ color: colors.muted, lineHeight: 21 }}>
        Raw cards on eBay that could be worth more graded. For each one it works out the likely sale price of the graded card, takes off selling fees and grading cost, and compares that with what the raw card costs.
      </Text>
      <Btn icon="trending-up-outline" label={busy ? 'Scanning…' : ran ? 'Scan again' : 'Scan for grade flips'} disabled={busy} onPress={scan} />
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        Checks up to 5 cards (your wishlist first). Graded prices have a small daily limit, so this runs only when you tap.
      </Text>
      {busy ? <Loading /> : null}
      {note ? <Text style={{ color: colors.muted, lineHeight: 21 }}>{note}</Text> : null}
      {ran && raw.length > 0 ? (
        <>
          <View style={{ gap: 8 }}>
            <Text style={{ color: colors.muted, fontSize: 12, letterSpacing: 2, fontWeight: '700' }}>YOUR ASSUMPTIONS</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <Text style={{ color: colors.text }}>Chance of PSA 10:</Text>
              {[20, 35, 50, 65].map((p) => (
                <Chip key={p} label={`${p}%`} active={chance === p} onPress={() => setChance(p)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <Text style={{ color: colors.text }}>Grading cost $</Text>
              <TextInput value={cost} onChangeText={setCost} keyboardType="decimal-pad" style={field} />
              <Text style={{ color: colors.text }}>Selling fee %</Text>
              <TextInput value={fee} onChangeText={setFee} keyboardType="decimal-pad" style={field} />
            </View>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
              The chance of a 10 is a guess. A card only reaches a 10 if it is clean, so judge the listing photos honestly. The rest of the odds keep a typical spread, and a grade with no price is counted at the raw price.
            </Text>
          </View>
          {rows.length === 0 ? (
            <Text style={{ color: colors.muted }}>Nothing to show with these numbers.</Text>
          ) : (
            rows.map(({ r, f }) => (
              <Pressable
                key={r.listing.item.id}
                onPress={() => Linking.openURL(epnLink(r.listing.item.url, 'pokeasset-flip')).catch(() => {})}
                style={{ flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}
              >
                {r.listing.item.image ? <Image source={{ uri: r.listing.item.image }} style={{ width: 64, height: 64, borderRadius: 8 }} resizeMode="contain" /> : <Image source={{ uri: r.card.images.small }} style={{ width: 46, height: 64, borderRadius: 6 }} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>{r.listing.item.title}</Text>
                  <Text style={{ color: colors.text }}>
                    Buy {formatMoney(r.listing.total)} · market {formatMoney(r.market)} · PSA 10 {formatMoney(r.psa10)}
                  </Text>
                  <Text style={{ color: f.verdict === 'flip' ? colors.green : f.verdict === 'thin' ? colors.amber : colors.muted, fontWeight: '800' }}>
                    {f.verdict === 'flip' ? 'Looks worth it' : f.verdict === 'thin' ? 'Thin margin' : 'Not worth it'} · expected {f.profit >= 0 ? '+' : '−'}{formatMoney(Math.abs(f.profit))} after fees
                  </Text>
                  {f.breakEven10 != null ? (
                    <Text style={{ color: colors.muted, fontSize: 12 }}>Breaks even at about a {Math.round(f.breakEven10 * 100)}% chance of a PSA 10.</Text>
                  ) : null}
                </View>
              </Pressable>
            ))
          )}
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            Estimates, not promises. Grading takes weeks, graded prices move, and a card can come back lower than you hoped. Raw listings can have wear that photos hide.
          </Text>
        </>
      ) : null}
    </Panel>
  );
}
