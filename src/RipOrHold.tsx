import React, { useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { colors, radius } from './theme';
import { Btn, Loading, Panel } from './ui';
import { SetInfo, fetchSetCards, formatMoney, marketPrice } from './api';
import { SealedItem } from './server';
import { BULK_PER_PACK_DEFAULT, PACKS_DEFAULT, TIERS, TierStat, boxEv, priceChange, ripVerdict, tierStats } from './ripHold';

const num = (s: string) => (s.trim() !== '' && !isNaN(Number(s)) && Number(s) >= 0 ? Number(s) : null);

/** Is a booster box worth more opened or left sealed? Uses the set's real card prices and pull counts you can change. */
export default function RipOrHold({ set, items }: { set: SetInfo; items: SealedItem[] }) {
  const box = useMemo(
    () => items.find((p) => p.market != null && /booster box/i.test(p.name) && !/case|half|display|bundle/i.test(p.name)) ?? null,
    [items],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<TierStat[] | null>(null);
  const [unpriced, setUnpriced] = useState(0);
  const [pulls, setPulls] = useState<Record<string, number>>(() => Object.fromEntries(TIERS.map((t) => [t.key, t.pulls])));
  const [packs, setPacks] = useState(String(PACKS_DEFAULT));
  const [bulk, setBulk] = useState(String(BULK_PER_PACK_DEFAULT));
  const [fee, setFee] = useState('13');
  const [price, setPrice] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const cards = await fetchSetCards(set.id);
      const rows = cards.map((c) => ({ rarity: c.rarity ?? null, price: marketPrice(c) }));
      setStats(tierStats(rows));
      setUnpriced(rows.filter((r) => r.price == null).length);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this set’s cards.');
    } finally {
      setBusy(false);
    }
  };

  const boxPrice = num(price) ?? box?.market ?? null;
  const calc = useMemo(() => {
    if (!stats) return null;
    const gross = boxEv(stats.map((s) => ({ avg: s.avg, pulls: pulls[s.key] ?? 0 })), num(packs) ?? PACKS_DEFAULT, num(bulk) ?? BULK_PER_PACK_DEFAULT);
    const keep = 1 - Math.min(100, num(fee) ?? 13) / 100;
    const net = gross * keep;
    return { gross, net, verdict: boxPrice != null ? ripVerdict(net, boxPrice) : null };
  }, [stats, pulls, packs, bulk, fee, boxPrice]);
  const change = useMemo(() => priceChange(box?.history ?? null), [box]);

  const field = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, color: colors.text, width: 90 } as const;
  const step = (k: string, d: number) => setPulls((p) => ({ ...p, [k]: Math.max(0, Math.round(((p[k] ?? 0) + d) * 10) / 10) }));

  return (
    <Panel style={{ gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>Rip or hold?</Text>
      <Text style={{ color: colors.muted, lineHeight: 21 }}>
        Compares what a booster box costs with the cards you would expect to pull, using this set’s real card prices. How many of each rarity you pull is a rough guess you can change.
      </Text>
      {!stats ? <Btn icon="calculator-outline" label={busy ? 'Loading cards…' : 'Work it out'} disabled={busy} onPress={load} /> : null}
      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 21 }}>{error}</Text> : null}
      {stats && calc ? (
        <>
          <View style={{ gap: 8 }}>
            {stats.map((s) => (
              <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{s.label}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {s.count} cards · avg {s.avg != null ? formatMoney(s.avg) : 'no price'}
                  </Text>
                </View>
                <Btn label="−" onPress={() => step(s.key, -0.5)} />
                <Text style={{ color: colors.text, fontWeight: '800', minWidth: 34, textAlign: 'center' }}>{pulls[s.key]}</Text>
                <Btn label="+" onPress={() => step(s.key, 0.5)} />
              </View>
            ))}
            <Text style={{ color: colors.muted, fontSize: 12 }}>The numbers on the right are cards of that kind per box.</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Text style={{ color: colors.text }}>Packs</Text>
            <TextInput value={packs} onChangeText={setPacks} keyboardType="number-pad" style={field} />
            <Text style={{ color: colors.text }}>Bulk $/pack</Text>
            <TextInput value={bulk} onChangeText={setBulk} keyboardType="decimal-pad" style={field} />
            <Text style={{ color: colors.text }}>Fee %</Text>
            <TextInput value={fee} onChangeText={setFee} keyboardType="decimal-pad" style={field} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Text style={{ color: colors.text }}>Box price $</Text>
            <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={box?.market != null ? String(box.market) : 'type it'} placeholderTextColor={colors.muted} style={field} />
            <Text style={{ color: colors.muted, fontSize: 12, flex: 1 }}>{box && num(price) == null ? `Using ${box.name}` : ''}</Text>
          </View>
          <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 4 }}>
            <Text style={{ color: colors.text }}>Cards you would pull: about {formatMoney(calc.gross)}</Text>
            <Text style={{ color: colors.text }}>After selling fees: about {formatMoney(calc.net)}</Text>
            <Text style={{ color: colors.text }}>Sealed box: {boxPrice != null ? formatMoney(boxPrice) : 'no price, type one above'}</Text>
            {calc.verdict ? (
              <Text style={{ color: calc.verdict === 'rip' ? colors.green : calc.verdict === 'hold' ? colors.amber : colors.muted, fontWeight: '800', fontSize: 16, marginTop: 4 }}>
                {calc.verdict === 'rip'
                  ? 'On these numbers, opening comes out ahead.'
                  : calc.verdict === 'hold'
                  ? 'On these numbers, the sealed box is worth more than what you would pull.'
                  : 'Too close to call on these numbers.'}
              </Text>
            ) : null}
            {change ? (
              <Text style={{ color: colors.muted, lineHeight: 20 }}>
                The sealed box price moved {change.pct >= 0 ? '+' : ''}{change.pct.toFixed(1)}% over the last {change.days} days. Past moves do not predict the next one.
              </Text>
            ) : null}
          </View>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            Averages treat every card of a rarity as equally likely, but a few chase cards carry most of the value, so real boxes swing a lot above and below this number. It leaves out shipping and your time to list cards. {unpriced > 0 ? `${unpriced} cards in this set have no price and count as nothing.` : ''}
          </Text>
        </>
      ) : null}
    </Panel>
  );
}
