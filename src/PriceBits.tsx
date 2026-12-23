import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Text, TextInput, View } from 'react-native';
import { colors, radius } from './theme';
import { Btn, Loading } from './ui';
import { AskingRange, ebaySoldUrl, fetchAskingRange } from './fallback';
import { sellQuery } from './shoebox';
import { Card } from './types';
import { formatMoney } from './api';
import { ebayNet, priceTiers } from './offer';
import { mapsLink, partnerShops, safeWebsite } from './shops';
import { NearbyShop, closeLabel, isZip, nearbyShops } from './nearby';

const ZIP_KEY = 'pokeasset.zip';
const open = (url: string) => Linking.openURL(url).catch(() => {});

/** Good price (green), Fair price (yellow), Lowball (red) for one card's estimated value. */
export function TierPills({ value }: { value: number }) {
  const t = priceTiers(value);
  if (!t) return null;
  const pill = (color: string, text: string) => (
    <View style={{ flex: 1, minWidth: 96, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: color }}>
      <Text style={{ color, fontWeight: '800', fontSize: 13, textAlign: 'center' }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      {pill(colors.green, `Good price: ${formatMoney(t.good)}+`)}
      {pill(colors.amber, `Fair price: ${formatMoney(t.fair)}+`)}
      {pill(colors.red, `Lowball: under ${formatMoney(t.lowball)}`)}
    </View>
  );
}

/** For a card with no catalog price: what sellers are asking on eBay now, clearly labeled as asking prices. */
export function AskingBox({ card }: { card: Card }) {
  const [state, setState] = useState<{ busy: boolean; range: AskingRange | null; error: boolean }>({ busy: true, range: null, error: false });
  useEffect(() => {
    let live = true;
    setState({ busy: true, range: null, error: false });
    fetchAskingRange(card)
      .then((range) => live && setState({ busy: false, range, error: false }))
      .catch(() => live && setState({ busy: false, range: null, error: true }));
    return () => { live = false; };
  }, [card.id]);
  return (
    <View style={{ gap: 8, backgroundColor: colors.tintSlot, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: colors.amber }}>
      <Text style={{ color: colors.amber, fontWeight: '800' }}>No catalog price yet. Here is what sellers are asking on eBay.</Text>
      {state.busy ? <Loading /> : null}
      {state.range ? (
        <>
          <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>{formatMoney(state.range.low)} to {formatMoney(state.range.high)}</Text>
          <Text style={{ color: colors.muted }}>Middle asking price about {formatMoney(state.range.median)}, from {state.range.count} current listings.</Text>
        </>
      ) : null}
      {!state.busy && !state.range ? (
        <Text style={{ color: colors.muted }}>{state.error ? 'Could not reach eBay right now.' : 'Not enough matching eBay listings to give a range.'}</Text>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        These are asking prices, not what cards sold for, and a search can include other printings. Use it as a rough guide only.
      </Text>
      <Btn icon="receipt-outline" label="See what it actually sold for" onPress={() => open(ebaySoldUrl(sellQuery(card)))} />
    </View>
  );
}

/** Opens eBay's sold listings for a card: real sale prices, free to look at. */
export function SoldButton({ card }: { card: Card }) {
  return <Btn icon="receipt-outline" label="See what it sold for on eBay" onPress={() => open(ebaySoldUrl(sellQuery(card)))} />;
}

/** Red-to-green bar with a marker at offer / value (0% to 120%). */
export function Gauge({ ratio, color, label }: { ratio: number; color: string; label: string }) {
  const pos = Math.max(0, Math.min(1, ratio / 1.2));
  return (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      <View style={{ height: 12, borderRadius: 6, flexDirection: 'row', overflow: 'hidden' }}>
        <View style={{ flex: 50, backgroundColor: colors.red }} />
        <View style={{ flex: 30, backgroundColor: colors.amber }} />
        <View style={{ flex: 40, backgroundColor: colors.green }} />
      </View>
      <View style={{ height: 14 }}>
        <View style={{ position: 'absolute', left: `${pos * 100}%` as any, marginLeft: -7, top: 0, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 12, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      </View>
      <Text style={{ color, fontWeight: '800', textAlign: 'center' }}>{label} · {Math.round(ratio * 100)}% of estimated value</Text>
    </View>
  );
}

/** "Where to sell nearby": uses the ZIP code saved on this device. Partner shops only; nothing is invented. */
export function NearbySell({ value }: { value?: number | null }) {
  const [zip, setZip] = useState('');
  useEffect(() => {
    AsyncStorage.getItem(ZIP_KEY).then((v) => { if (v && isZip(v)) setZip(v); }).catch(() => {});
  }, []);
  const onZip = (t: string) => {
    const clean = t.replace(/\D/g, '').slice(0, 5);
    setZip(clean);
    if (isZip(clean)) AsyncStorage.setItem(ZIP_KEY, clean).catch(() => {});
  };
  const valid = isZip(zip);
  const shops = useMemo(() => nearbyShops(partnerShops() as NearbyShop[], zip).slice(0, 3), [zip]);
  const row = { backgroundColor: colors.tintSlot, borderRadius: radius.md ?? 12, padding: 12, gap: 2 } as const;
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Where to sell nearby</Text>
      <TextInput
        value={zip}
        onChangeText={onZip}
        keyboardType="number-pad"
        maxLength={5}
        placeholder="Your 5-digit ZIP code"
        placeholderTextColor={colors.muted}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 16 }}
      />
      {valid && shops.map(({ shop, score }) => {
        const site = safeWebsite(shop.website);
        const place = [shop.address, shop.city].filter(Boolean).join(', ');
        return (
          <View key={shop.slug} style={row}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{shop.name}</Text>
            {place ? <Text style={{ color: colors.muted }}>{place}</Text> : null}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {[shop.buysCards ? 'Buys cards' : 'Ask if they buy cards', closeLabel(score)].filter(Boolean).join(' · ')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              {site ? <Btn label="Website" onPress={() => open(site)} /> : null}
              {place ? <Btn label="Directions" onPress={() => open(mapsLink(shop))} /> : null}
            </View>
          </View>
        );
      })}
      {valid && shops.length === 0 ? (
        <Btn icon="map-outline" label={`Find shops that buy cards near ${zip}`} onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`pokemon card shop that buys cards near ${zip}`)}`)} />
      ) : null}
      {!valid ? <Text style={{ color: colors.muted }}>Type your ZIP code to see shops near you.</Text> : null}
      {value != null && value > 0 ? (
        <View style={row}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>eBay (sell it yourself)</Text>
          <Text style={{ color: colors.muted }}>You would keep about {formatMoney(ebayNet(value))} after fees, before shipping.</Text>
        </View>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12 }}>Your ZIP stays on this device. Shops are ordered by ZIP similarity, a rough guide. Shops usually pay less than market, so get a second quote.</Text>
    </View>
  );
}
