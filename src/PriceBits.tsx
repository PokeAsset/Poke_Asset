import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import { colors, radius } from './theme';
import { Btn, Loading, notify } from './ui';
import { AskingRange, ebaySoldUrl, fetchAskingRange } from './fallback';
import { sellQuery } from './shoebox';
import { Card } from './types';
import { AuthRead, LocalShop, LocalShops, checkAuthenticity, fetchLocalShops } from './server';
import { PhotoData } from './ui';
import { copyText } from './share';
import { AUTH_CHECKS, CASH_RANGE, CREDIT_RANGE, VINTAGE_ROWS, VINTAGE_WARNING, canBeShadowless, counterOffer, ebayTitle, isVintage, listingDescription, payoutRange } from './extras';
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
        <View style={{ flex: 70, backgroundColor: colors.red }} />
        <View style={{ flex: 20, backgroundColor: colors.amber }} />
        <View style={{ flex: 30, backgroundColor: colors.green }} />
      </View>
      <View style={{ height: 14 }}>
        <View style={{ position: 'absolute', left: `${pos * 100}%` as any, marginLeft: -7, top: 0, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 12, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      </View>
      <Text style={{ color, fontWeight: '800', textAlign: 'center' }}>{label} · {Math.round(ratio * 100)}% of estimated value</Text>
    </View>
  );
}

const money = (n: number) => formatMoney(n);
const range = (r: [number, number]) => `${money(r[0])} to ${money(r[1])}`;

/** Typical shop payouts as ranges: cash today vs store credit. Not any one shop's offer. */
export function Payouts({ value }: { value?: number | null }) {
  if (value == null || !(value > 0)) return null;
  return (
    <View style={{ gap: 2, marginTop: 4 }}>
      <Text style={{ color: colors.green, fontWeight: '700', fontSize: 13 }}>Est. cash today: {range(payoutRange(value, CASH_RANGE))}</Text>
      <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 13 }}>Est. store credit: {range(payoutRange(value, CREDIT_RANGE))}</Text>
    </View>
  );
}

/** Card and hobby shops near a ZIP code, from OpenStreetMap through the PokéAsset server. */
export function LocalShopsList({ zip, value }: { zip: string; value?: number | null }) {
  const [state, setState] = useState<{ busy: boolean; data: LocalShops | null; error: string }>({ busy: false, data: null, error: '' });
  const valid = isZip(zip);
  useEffect(() => {
    if (!valid) {
      setState({ busy: false, data: null, error: '' });
      return;
    }
    let live = true;
    setState({ busy: true, data: null, error: '' });
    fetchLocalShops(zip)
      .then((data) => live && setState({ busy: false, data, error: '' }))
      .catch(() => live && setState({ busy: false, data: null, error: 'The free map service is busy right now. Wait a minute and try again, or use the map search button below.' }));
    return () => { live = false; };
  }, [zip]);
  if (!valid) return null;
  const row = { backgroundColor: colors.tintSlot, borderRadius: radius.md, padding: 12, gap: 2 } as const;
  const maps = (s: LocalShop) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name} ${s.address}`.trim())}`;
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Card and hobby shops near {zip}</Text>
      {state.busy ? <Loading /> : null}
      {state.error ? <Text style={{ color: colors.red }}>{state.error}</Text> : null}
      {state.data && state.data.shops.length === 0 ? (
        <Text style={{ color: colors.muted }}>No shops found in the map data within {state.data.radiusMiles} miles. Try a map search below.</Text>
      ) : null}
      {state.data?.shops.map((s) => (
        <View key={`${s.name}-${s.lat}`} style={row}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }}>{s.name}</Text>
            <Text style={{ color: colors.muted }}>{s.miles} mi</Text>
          </View>
          {s.address ? <Text style={{ color: colors.muted }}>{s.address}</Text> : null}
          <Text style={{ color: colors.muted, fontSize: 13 }}>{s.cardLikely ? 'Looks like a card or game shop. ' : 'Hobby or toy shop. '}Call and ask if they buy Pokémon cards.</Text>
          <Payouts value={value} />
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
            <Btn label="Directions" onPress={() => open(maps(s))} />
            {s.website ? <Btn label="Website" onPress={() => open(s.website as string)} /> : null}
            {s.phone ? <Btn label="Call" onPress={() => open(`tel:${s.phone!.replace(/[^+\d]/g, '')}`)} /> : null}
          </View>
        </View>
      ))}
      <Btn icon="map-outline" label={`Search maps for shops that buy cards near ${zip}`} onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`pokemon card shop that buys cards near ${zip}`)}`)} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        {state.data?.source === 'Google Maps' ? 'Shop list from Google Maps, so hours and details can change.' : 'Shop list from OpenStreetMap, which volunteers keep up to date, so it can be incomplete or out of date.'} Payouts are typical ranges, not any shop's offer: shops set their own rates, so ask before you go.
      </Text>
    </View>
  );
}

/** "Where to sell nearby": ZIP code saved on this device, partner shops, then shops from the map. */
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
  const row = { backgroundColor: colors.tintSlot, borderRadius: radius.md, padding: 12, gap: 2 } as const;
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
      {!valid ? <Text style={{ color: colors.muted }}>Type your ZIP code to see shops near you.</Text> : null}
      {valid && shops.map(({ shop, score }) => {
        const site = safeWebsite(shop.website);
        const place = [shop.address, shop.city].filter(Boolean).join(', ');
        return (
          <View key={shop.slug} style={row}>
            <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '700' }}>PokéAsset partner</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{shop.name}</Text>
            {place ? <Text style={{ color: colors.muted }}>{place}</Text> : null}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {[shop.buysCards ? 'Buys cards' : 'Ask if they buy cards', closeLabel(score)].filter(Boolean).join(' · ')}
            </Text>
            <Payouts value={value} />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              {site ? <Btn label="Website" onPress={() => open(site)} /> : null}
              {place ? <Btn label="Directions" onPress={() => open(mapsLink(shop))} /> : null}
            </View>
          </View>
        );
      })}
      <LocalShopsList zip={zip} value={value} />
      {value != null && value > 0 ? (
        <View style={row}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>eBay (sell it yourself)</Text>
          <Text style={{ color: colors.muted }}>You would keep about {formatMoney(ebayNet(value))} after fees, before shipping.</Text>
        </View>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12 }}>Your ZIP code is saved on this device. It is sent to the PokéAsset server only to look up shops near it.</Text>
    </View>
  );
}

/** Looks like a vintage card? Show how to tell 1st Edition and Shadowless from Unlimited. */
export function VintagePanel({ card }: { card: Card }) {
  const [openIt, setOpenIt] = useState(true);
  if (!isVintage(card)) return null;
  const shadow = canBeShadowless(card);
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.gold, borderRadius: radius.md, padding: 14 }}>
      <Pressable onPress={() => setOpenIt(!openIt)}>
        <Text style={{ color: colors.gold, fontWeight: '800', fontSize: 16 }}>Old card: is it 1st Edition{shadow ? ' or Shadowless' : ''}? {openIt ? '▲' : '▼'}</Text>
      </Pressable>
      {openIt ? (
        <>
          <Text style={{ color: colors.text }}>{VINTAGE_WARNING}</Text>
          {VINTAGE_ROWS.filter((r) => shadow || r.what !== 'Shadow').map((r) => (
            <View key={r.what} style={{ gap: 2 }}>
              <Text style={{ color: colors.muted, fontWeight: '800', letterSpacing: 2, fontSize: 12 }}>{r.what.toUpperCase()}</Text>
              <Text style={{ color: colors.text }}>1st Edition: {r.first}</Text>
              {shadow ? <Text style={{ color: colors.text }}>Shadowless: {r.shadowless}</Text> : null}
              <Text style={{ color: colors.text }}>Unlimited: {r.unlimited}</Text>
            </View>
          ))}
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Pick the matching printing in the price above. If you are not sure, treat the price as unconfirmed and get it looked at before you sell.
          </Text>
        </>
      ) : null}
    </View>
  );
}

const AUTH_LOOK: Record<string, { title: string; color: string }> = {
  no_flags: { title: 'No obvious red flags', color: colors.green },
  some_flags: { title: 'Some red flags: look closer', color: colors.amber },
  likely_fake: { title: 'Signs this may be a fake', color: colors.red },
  cannot_tell: { title: "Can't tell from this photo", color: colors.muted },
};

/**
 * "Is it real?": an AI screening of the scan photo plus a checklist the owner ticks off.
 * One phone photo cannot prove a card is real or fake, and the panel says so.
 */
export function AuthPanel({ photo, hint, autoRun }: { photo?: PhotoData | null; hint?: string; autoRun?: boolean }) {
  const [openIt, setOpenIt] = useState(!!photo);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<AuthRead | null>(null);
  const [err, setErr] = useState('');
  const n = Object.values(done).filter(Boolean).length;
  useEffect(() => {
    setRead(null);
    setErr('');
  }, [photo?.uri]);
  const run = async () => {
    if (!photo || busy) return;
    setBusy(true);
    setErr('');
    setRead(null);
    try {
      setRead(await checkAuthenticity(photo, hint));
    } catch (e: any) {
      setErr(e?.message ?? 'The check failed. Try again.');
    } finally {
      setBusy(false);
    }
  };
  // Suspicious or unrecognised cards are checked straight away, without waiting for a tap.
  useEffect(() => {
    if (autoRun && photo) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, photo?.uri]);
  const look = read ? AUTH_LOOK[read.verdict] : null;
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: look?.color ?? colors.border, borderRadius: radius.md, padding: 14 }}>
      <Pressable onPress={() => setOpenIt(!openIt)}>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Real or fake? {openIt ? '▲' : '▼'}</Text>
      </Pressable>
      {openIt ? (
        <>
          {photo ? (
            <>
              <Btn kind="gold" icon="shield-checkmark-outline" label={busy ? 'Looking closely…' : read ? 'Check again' : 'Check this photo for signs of a fake'} disabled={busy} onPress={run} />
              {busy ? <Loading /> : null}
              {err ? <Text style={{ color: colors.red }}>{err}</Text> : null}
              {read && look ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: look.color, fontSize: 20, fontWeight: '800' }}>{look.title}</Text>
                  {read.summary ? <Text style={{ color: colors.text }}>{read.summary}</Text> : null}
                  {read.flags?.length ? (
                    <>
                      <Text style={{ color: colors.red, fontWeight: '700' }}>What looks wrong</Text>
                      {read.flags.map((f) => <Text key={f} style={{ color: colors.text }}>• {f}</Text>)}
                    </>
                  ) : null}
                  {read.looksGood?.length ? (
                    <>
                      <Text style={{ color: colors.green, fontWeight: '700' }}>What looks normal</Text>
                      {read.looksGood.map((f) => <Text key={f} style={{ color: colors.text }}>• {f}</Text>)}
                    </>
                  ) : null}
                  {read.cannotJudge?.length ? <Text style={{ color: colors.muted, fontSize: 13 }}>Could not judge: {read.cannotJudge.join(', ')}.</Text> : null}
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    An AI screening of one photo, not proof. Even "no obvious red flags" does not mean a card is real, and a warning does not prove it is fake. Only a grading company or an expert can authenticate a card. Do not use this result to tell a buyer a card is genuine.
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={{ color: colors.muted, fontSize: 13 }}>Scan a card to let the AI look at your photo. You can also use the checklist below.</Text>
          )}
          <Text style={{ color: colors.muted, fontWeight: '700', marginTop: 4 }}>Check it yourself ({n}/{AUTH_CHECKS.length})</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            Compare with a card you know is real. If a buyer says yours is fake to lower the price, these are things you can point to.
          </Text>
          {AUTH_CHECKS.map((c) => (
            <Pressable key={c.id} onPress={() => setDone({ ...done, [c.id]: !done[c.id] })} style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={{ color: done[c.id] ? colors.green : colors.muted, fontSize: 20 }}>{done[c.id] ? '✓' : '○'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{c.title}</Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{c.how}</Text>
              </View>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** Ready-to-paste eBay title and description, and a counter-offer reply, from the card's value. */
export function ListingPanel({ card, condition, value, printing, offer }: { card: Card; condition: string; value: number; printing?: string; offer?: number | null }) {
  const [openIt, setOpenIt] = useState(false);
  const title = ebayTitle(card, condition, printing);
  const desc = listingDescription(card, condition, value, printing);
  const counter = offer != null ? counterOffer(value, offer, `my ${card.name}`) : null;
  const copy = async (what: string, text: string) => {
    const ok = await copyText(text);
    notify(ok ? 'Copied' : 'Could not copy', ok ? `${what} is copied. Paste it where you need it.` : 'Select the text and copy it by hand.');
  };
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 14 }}>
      <Pressable onPress={() => setOpenIt(!openIt)}>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Write my listing and reply {openIt ? '▲' : '▼'}</Text>
      </Pressable>
      {openIt ? (
        <>
          <Text style={{ color: colors.muted, fontWeight: '700' }}>eBay title ({title.length}/80)</Text>
          <Text selectable style={{ color: colors.text }}>{title}</Text>
          <Btn label="Copy title" onPress={() => copy('The title', title)} />
          <Text style={{ color: colors.muted, fontWeight: '700' }}>Description</Text>
          <Text selectable style={{ color: colors.text }}>{desc}</Text>
          <Btn label="Copy description" onPress={() => copy('The description', desc)} />
          {counter ? (
            <>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>{counter.accept ? 'Reply to accept the offer' : `Counter-offer reply (asks for ${money(counter.suggested)})`}</Text>
              <Text selectable style={{ color: colors.text }}>{counter.text}</Text>
              <Btn kind="gold" label="Copy reply" onPress={() => copy('The reply', counter.text)} />
            </>
          ) : (
            <Text style={{ color: colors.muted, fontSize: 13 }}>Type an offer in the offer box to get a counter-offer reply written for you.</Text>
          )}
          <Text style={{ color: colors.muted, fontSize: 12 }}>Check the title and description match your actual card and photos before you post.</Text>
        </>
      ) : null}
    </View>
  );
}
