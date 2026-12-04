import React, { useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { colors } from './theme';
import { Btn, Chip, Panel } from './ui';
import { formatMoney, marketPrice } from './api';
import { EBAY_DISCLOSURE, epnLink, searchEbay } from './server';
import { GradeKey, lowestFor } from './deals';
import { Card } from './types';

const GRADES: GradeKey[] = ['raw', 'PSA 10', 'PSA 9'];

/** Card page: what this card costs on eBay right now (asking prices, not sold prices), raw or as a PSA 10 / PSA 9 slab. */
export function EbayPanel({ card }: { card: Card }) {
  const [grade, setGrade] = useState<GradeKey>('raw');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<{ item: any; total: number }[] | null>(null);
  const market = marketPrice(card);

  const load = async (g: GradeKey) => {
    setBusy(true);
    setError('');
    setRows(null);
    try {
      const num = String(card.number ?? '').split('/')[0];
      const r = await searchEbay(`${card.name} ${num} ${g === 'raw' ? '' : g}`.trim(), 'price-low', 'cards', 0, { buy: 'bin', limit: 50 });
      setRows(lowestFor(r.items, card, g).slice(0, 5));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load eBay listings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel style={{ gap: 10 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>On eBay right now</Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {GRADES.map((g) => (
          <Chip key={g} label={g === 'raw' ? 'Raw (ungraded)' : g} active={grade === g} onPress={() => { setGrade(g); if (rows || error) load(g); }} />
        ))}
      </View>
      {rows == null && !busy && !error ? <Btn icon="pricetags-outline" label={`Check eBay prices (${grade === 'raw' ? 'raw' : grade})`} onPress={() => load(grade)} /> : null}
      {busy ? <Text style={{ color: colors.muted }}>Checking eBay…</Text> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 21 }}>{error}</Text> : null}
      {rows && rows.length === 0 ? <Text style={{ color: colors.muted, lineHeight: 21 }}>No matching Buy It Now listings found right now.</Text> : null}
      {rows && rows.length > 0 ? (
        <>
          <Text style={{ color: colors.text, fontWeight: '800' }}>
            Lowest asking: {formatMoney(rows[0].total)}
            {grade === 'raw' && market ? <Text style={{ color: colors.muted, fontWeight: '600' }}>{'  '}(market {formatMoney(market)})</Text> : null}
          </Text>
          {rows.map(({ item, total }) => (
            <Pressable key={item.id} onPress={() => Linking.openURL(epnLink(item.url, 'pokeasset-card')).catch(() => {})} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              {item.image ? <Image source={{ uri: item.image }} style={{ width: 52, height: 52, borderRadius: 8 }} resizeMode="contain" /> : <View style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: colors.tintSlot }} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13 }} numberOfLines={2}>{item.title}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{item.condition ?? ''}{item.shipping ? ` · incl. ${formatMoney(item.shipping)} shipping` : ''}</Text>
              </View>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{formatMoney(total)}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        These are asking prices from sellers, not what cards sold for. Matches are found by name and number in the title and may not be the exact printing. {EBAY_DISCLOSURE}
      </Text>
    </Panel>
  );
}
