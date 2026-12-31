import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { colors, radius } from './theme';
import { Btn, Loading, notify } from './ui';
import { AskingRange, ebaySoldUrl, fetchAskingRange } from './fallback';
import { sellQuery } from './shoebox';
import { Card, Condition } from './types';
import { CONDITION_FACTORS } from './valuePrefs';
import { AuthRead, CardGuess, ForeignCard, LocalShop, LocalShops, checkAuthenticity, fetchLocalShops, lookupForeignCard, fetchTrends, Trends } from './server';
import { PhotoData } from './ui';
import { copyText } from './share';
import { sellCompare } from './offer';
import { trendPill } from './trendpill';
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
/** "What you would keep" at each place, with the offer included so it can be compared at a glance. */
export function SellCompare({ value, offer }: { value: number; offer: number | null }) {
  const c = sellCompare(value, offer);
  if (!c) return null;
  const top = c.options[0].keep;
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>What you would keep</Text>
      {c.options.map((o) => (
        <View key={o.id} style={{ gap: 3 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontWeight: o.id === 'offer' ? '800' : '600' }}>{o.label}</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{formatMoney(o.keep)}</Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border }}>
            <View style={{ height: 6, borderRadius: 3, width: `${top > 0 ? Math.max(3, (o.keep / top) * 100) : 3}%`, backgroundColor: o.id === 'offer' ? colors.gold : colors.green }} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{o.note}</Text>
        </View>
      ))}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
        Estimates only. Assumes about {formatMoney(c.ship)} shipping and the standard fees for a normal seller account. Your fees can differ.
      </Text>
    </View>
  );
}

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
export function NearbySell({ value, bare }: { value?: number | null; bare?: boolean }) {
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
      {bare ? null : <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Where to sell nearby</Text>}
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
      {!bare && value != null && value > 0 ? (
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

/* ---------------- update 47: confidence, history, alerts, corrections ---------------- */

import { fetchGraded, sendScanCorrection } from './server';
import { MarketChart, PriceChart } from './charts';
import { useStore } from './store';
import { Confidence } from './scanlogic';
import { typicalPrice } from './scanlogic';
import { SeriesPoint } from './types';

/** Raw price history for one card from the price service (one request, kept in memory). */
const historyMemo = new Map<string, SeriesPoint[] | null>();
export function useRawHistory(card: Card | null): { busy: boolean; points: SeriesPoint[] | null; typical: { value: number; n: number } | null } {
  const [state, setState] = useState<{ busy: boolean; points: SeriesPoint[] | null }>({ busy: false, points: null });
  useEffect(() => {
    if (!card) return;
    if (historyMemo.has(card.id)) {
      setState({ busy: false, points: historyMemo.get(card.id) ?? null });
      return;
    }
    let live = true;
    setState({ busy: true, points: null });
    fetchGraded(card)
      .then((g) => {
        const pts = g?.rawHistory && g.rawHistory.length ? g.rawHistory : null;
        historyMemo.set(card.id, pts);
        live && setState({ busy: false, points: pts });
      })
      .catch(() => live && setState({ busy: false, points: null }));
    return () => {
      live = false;
    };
  }, [card?.id]);
  const typical = useMemo(() => typicalPrice(state.points), [state.points]);
  return { ...state, typical };
}

const CONF_LOOK = {
  high: { label: 'Price confidence: high', color: colors.green },
  medium: { label: 'Price confidence: medium', color: colors.amber },
  low: { label: 'Price confidence: low', color: colors.red },
} as const;

/** Says how far to trust the price: old, thin or jumping prices get an honest warning and a range. */
export function ConfidenceBadge({ conf, market }: { conf: Confidence | null; market: number | null }) {
  if (!conf || market == null) return null;
  const look = CONF_LOOK[conf.level];
  const showRange = conf.level !== 'high' && conf.low != null && conf.high != null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: look.color, fontWeight: '800' }}>{look.label}</Text>
      {showRange ? <Text style={{ color: colors.text }}>Listings run from {formatMoney(conf.low)} to {formatMoney(conf.high)}, so treat {formatMoney(market)} as a middle guess.</Text> : null}
      {(conf.good ?? []).map((r) => (
        <Text key={r} style={{ color: colors.green, fontSize: 13 }}>✓ {r}</Text>
      ))}
      {conf.reasons.map((r) => (
        <Text key={r} style={{ color: colors.muted, fontSize: 13 }}>• {r}</Text>
      ))}
    </View>
  );
}

/** Price history line for the scanned card. */
export function HistoryPanel({ busy, points }: { busy: boolean; points: SeriesPoint[] | null }) {
  if (busy) return <Loading />;
  if (!points || points.length < 2) return <Text style={{ color: colors.muted, fontSize: 13 }}>No price history for this card yet.</Text>;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Sell now or wait?</Text>
      <PriceChart series={[{ label: 'Price', points: points.map((p) => ({ date: p.date, price: p.price })) }]} />
    </View>
  );
}

/** "Tell me when this card hits $X". Checked each time the app is opened and prices refresh. It is not a push notification. */
export function AlertBox({ card, market }: { card: Card; market: number | null }) {
  const { addAlert, alerts } = useStore();
  const [text, setText] = useState('');
  const [done, setDone] = useState('');
  if (market == null) return null;
  const target = Number(text.replace(/[^0-9.]/g, ''));
  const have = alerts.filter((a) => a.card.id === card.id).length;
  const add = (dir: 'below' | 'above') => {
    if (!isFinite(target) || target <= 0) return notify('Type a price first', 'Enter the price in dollars, like 25.');
    addAlert(card, target, dir);
    setDone(`Saved. You'll see it on the Home screen when ${card.name} ${dir === 'below' ? 'drops to' : 'reaches'} ${formatMoney(target)}.`);
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Price alert</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder={`Price in dollars (now ${formatMoney(market)})`}
        placeholderTextColor={colors.muted}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 18 }}
      />
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Btn icon="trending-down" label="Tell me if it drops to this" onPress={() => add('below')} />
        <Btn icon="trending-up" label="Tell me if it rises to this" onPress={() => add('above')} />
      </View>
      {done ? <Text style={{ color: colors.green }}>{done}</Text> : null}
      {have && !done ? <Text style={{ color: colors.muted, fontSize: 13 }}>You already watch this card ({have}).</Text> : null}
      <Text style={{ color: colors.muted, fontSize: 12 }}>Alerts are checked when you open the app and prices refresh. There are no push notifications yet.</Text>
    </View>
  );
}

/** "This is wrong": tells me what the scanner said and what the card really was. No photo is sent or stored. */
export function WrongButton({ said, how }: { said: string; how: string }) {
  const [openIt, setOpenIt] = useState(false);
  const [actual, setActual] = useState('');
  const [sent, setSent] = useState(false);
  if (sent) return <Text style={{ color: colors.green }}>Thanks. This helps me make the scanner better.</Text>;
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setOpenIt(!openIt)}>
        <Text style={{ color: colors.gold, fontWeight: '700' }}>{openIt ? 'Never mind' : 'This is wrong'}</Text>
      </Pressable>
      {openIt ? (
        <>
          <TextInput
            value={actual}
            onChangeText={setActual}
            placeholder="What card is it really? Name, set, number"
            placeholderTextColor={colors.muted}
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 16 }}
          />
          <Btn
            kind="gold"
            label="Send correction"
            onPress={() => {
              if (actual.trim().length < 3) return notify('Add the right card', 'Type the card name, and the number if you can see it.');
              sendScanCorrection(said, actual, how).catch(() => {});
              setSent(true);
            }}
          />
          <Text style={{ color: colors.muted, fontSize: 12 }}>Only these words are sent. Your photo is not saved.</Text>
        </>
      ) : null}
    </View>
  );
}

/** What a non-English card is, from the TCGdex catalog (name, set, picture). No price: other-language prices are a different market. */
export function ForeignMatch({ guess }: { guess: CardGuess }) {
  const [state, setState] = useState<{ busy: boolean; cards: ForeignCard[]; err: string }>({ busy: true, cards: [], err: '' });
  const key = `${guess.language}|${guess.printedName ?? guess.name}|${guess.number}|${guess.printedTotal}`;
  useEffect(() => {
    let live = true;
    setState({ busy: true, cards: [], err: '' });
    lookupForeignCard(guess)
      .then((cards) => live && setState({ busy: false, cards, err: '' }))
      .catch((e) => live && setState({ busy: false, cards: [], err: e?.message ?? 'Lookup failed.' }));
    return () => {
      live = false;
    };
  }, [key]);
  const top = state.cards[0];
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 }}>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{guess.language} card catalog match</Text>
      {state.busy ? <Loading /> : null}
      {top ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {top.image ? <Image source={{ uri: top.image }} style={{ width: 70, height: 98, borderRadius: 5 }} resizeMode="contain" /> : null}
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{top.name}</Text>
            <Text style={{ color: colors.muted }}>{top.setName}{top.localId ? ` · #${top.localId}` : ''}{top.setTotal ? `/${top.setTotal}` : ''}</Text>
            {top.rarity ? <Text style={{ color: colors.muted }}>{top.rarity}</Text> : null}
          </View>
        </View>
      ) : null}
      {!state.busy && !top ? <Text style={{ color: colors.muted }}>{state.err || 'Could not find this card in the free card catalog.'}</Text> : null}
      {state.cards.length > 1 ? <Text style={{ color: colors.muted, fontSize: 13 }}>Other possible matches: {state.cards.slice(1).map((c) => `${c.name} (${c.setName})`).join(', ')}</Text> : null}
      <Btn icon="receipt-outline" label={`See ${guess.language} sold listings on eBay`} onPress={() => Linking.openURL(ebaySoldUrl(`${top?.name ?? guess.name ?? ''} ${guess.language} ${guess.number ?? ''}`)).catch(() => {})} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>The catalog tells you what the card is. It does not give a trustworthy price for this language, so check the sold listings.</Text>
    </View>
  );
}

/** Market chart in US dollars with three views only: 1 day, 7 days, 30 days. Every number is tied to the TCGplayer price the app shows. */
const TREND_LOOKS: { label: string; cond: Condition }[] = [
  { label: 'Like New', cond: 'Near Mint' },
  { label: 'Lightly Played', cond: 'Lightly Played' },
  { label: 'Played', cond: 'Moderately Played' },
  { label: 'Damaged', cond: 'Damaged' },
];

export function TrendsPanel({ name, number, setName, total, price, condition, onData }: { name: string; number: string; setName: string; total?: string | number | null; price?: number | null; condition?: Condition; onData?: (t: Trends | null) => void }) {
  const [t, setT] = useState<Trends | null>(null);
  const [cond, setCond] = useState<Condition>(condition ?? 'Near Mint');
  useEffect(() => {
    if (condition) setCond(condition);
  }, [condition]);
  const factor = CONDITION_FACTORS[cond] ?? 1;
  const [view, setView] = useState<'1D' | '7D' | '30D'>('7D');
  useEffect(() => {
    let live = true;
    setT(null);
    fetchTrends(name, number, setName, total, price).then((r) => {
      if (!live) return;
      setT(r);
      onData?.(r);
    });
    return () => {
      live = false;
    };
  }, [name, number, setName, total, price]);
  if (!t || !t.available || (t.day1 == null && t.day7 == null && t.day30 == null)) return null;
  const usd = t.currency === 'USD';
  const sym = usd ? '$' : '€';
  const now = t.usdMarket != null ? Math.round(t.usdMarket * factor * 100) / 100 : null;
  const sc = (v: number | null | undefined) => (v == null ? v : Math.round(v * factor * 100) / 100);
  const DAY = 86400000;
  const day = (back: number) => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);
  const days = view === '1D' ? 1 : view === '7D' ? 7 : 30;
  // real nightly readings when the sync has saved enough of them for this window, otherwise the three averages
  let pts: { date: string; price: number }[] = [];
  const real = (t.realHistory ? t.history ?? [] : []).filter((p) => p.date >= day(days));
  // The 1-day average rests on very few sales and can sit far from today's price. It is used only when it is close
  // to today's price (within 2%); otherwise the last day is drawn flat, so a thin average never shows as a drop.
  const d1ok = t.day1 != null && now != null && !t.day1Thin && Math.abs(t.day1 * factor - now) / now <= 0.02;
  const flatDay = view === '1D' && real.length < 2 && !d1ok;
  if (real.length >= 2) pts = real;
  else if (usd && now != null) {
    const d1 = d1ok ? t.day1 : null;
    const raw: { date: string; price: number | null | undefined }[] =
      view === '1D'
        ? [{ date: day(1), price: d1 ?? now / factor }]
        : view === '7D'
          ? [{ date: day(7), price: t.day7 }, { date: day(1), price: d1 }]
          : [{ date: day(30), price: t.day30 }, { date: day(7), price: t.day7 }, { date: day(1), price: d1 }];
    pts = [...raw.filter((p): p is { date: string; price: number } => typeof p.price === 'number'), { date: day(0), price: now / factor }];
  }
  // one point per day so a finger or mouse can read any day: days between known readings are straight-line estimates
  if (real.length < 2 && view !== '1D' && pts.length >= 2) {
    const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
    const out: { date: string; price: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const span = Math.max(1, Math.round((at(b.date) - at(a.date)) / DAY));
      for (let k = 0; k < span; k++) out.push({ date: new Date(at(a.date) + k * DAY).toISOString().slice(0, 10), price: Math.round((a.price + ((b.price - a.price) * k) / span) * 100) / 100 });
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  pts = pts.map((p) => ({ ...p, price: Math.round(p.price * factor * 100) / 100 }));
  const pill = trendPill(now, sc(t.day30));
  const change = flatDay ? 0 : pts.length >= 2 ? Math.round(((pts[pts.length - 1].price - pts[0].price) / pts[0].price) * 1000) / 10 : null;
  const chips: { label: string; v: number | null | undefined; thin?: boolean }[] = [
    { label: '1 day', v: sc(t.day1), thin: t.day1 != null && !d1ok },
    { label: '7 day', v: sc(t.day7) },
    { label: '30 day', v: sc(t.day30) },
  ];
  return (
    <View style={{ gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Market trend</Text>
        {flatDay ? (
          <Text style={{ color: colors.muted, fontWeight: '700' }}>No 1-day change recorded</Text>
        ) : change != null ? (
          <Text style={{ color: change >= 0 ? colors.green : colors.amber, fontWeight: '800' }}>
            {change >= 0 ? '▲' : '▼'} {Math.abs(change)}% <Text style={{ color: colors.muted, fontWeight: '400', fontSize: 12 }}>over {days === 1 ? '1 day' : `${days} days`}</Text>
          </Text>
        ) : null}
      </View>
      {usd && pill ? (
        <View style={{ alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: pill.tone === 'up' ? colors.green : pill.tone === 'down' ? colors.amber : colors.border }}>
          <Text style={{ color: pill.tone === 'up' ? colors.green : pill.tone === 'down' ? colors.amber : colors.text, fontWeight: '800' }}>{pill.tone === 'up' ? '▲ ' : pill.tone === 'down' ? '▼ ' : '● '}{pill.label}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {TREND_LOOKS.map((l) => (
          <Pressable key={l.label} onPress={() => setCond(l.cond)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: cond === l.cond ? colors.gold : colors.border, backgroundColor: cond === l.cond ? colors.tintGold : 'transparent' }}>
            <Text style={{ color: cond === l.cond ? colors.gold : colors.text, fontWeight: '700', fontSize: 13 }}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['1D', '7D', '30D'] as const).map((v) => (
          <Pressable key={v} onPress={() => setView(v)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: view === v ? colors.text : 'transparent' }}>
            <Text style={{ color: view === v ? colors.bg : colors.text, fontWeight: '800' }}>{v === '1D' ? '1 day' : v === '7D' ? '7 days' : '30 days'}</Text>
          </Pressable>
        ))}
      </View>
      {usd && pts.length >= 2 ? (
        <MarketChart key={view + cond} series={[{ label: 'Market price (USD)', points: pts }]} height={180} hideRanges rangeLabel={`past ${days === 1 ? 'day' : days + ' days'}`} />
      ) : (
        <Text style={{ color: colors.muted, fontSize: 13 }}>Not enough price history for this view yet.</Text>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {chips.map((c) => (
          <View key={c.label} style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 8, alignItems: 'center' }}>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{c.label} avg</Text>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{c.v == null ? 'n/a' : `${sym}${c.v.toFixed(2)}`}</Text>
            {c.thin ? <Text style={{ color: colors.amber, fontSize: 11 }}>few sales</Text> : null}
          </View>
        ))}
      </View>
      {now != null ? <Text style={{ color: colors.text, fontSize: 13 }}>Market price right now ({TREND_LOOKS.find((l) => l.cond === cond)?.label ?? cond}, TCGplayer US): <Text style={{ fontWeight: '800' }}>${now.toFixed(2)}</Text></Text> : null}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
        {usd
          ? t.scaled
            ? 'The line ends at the market price shown above. The 1, 7 and 30 day levels follow how the European (Cardmarket) market has moved and are scaled to that US price, so all numbers agree. Days between the known averages are estimated straight lines, so drag along the line to read any day as a guide, not an exact sale. A real day-by-day US line fills in as the app saves nightly prices.'
            : `The averages come from Cardmarket, the European market, converted to US dollars at about ${t.rate ? t.rate.toFixed(3) : ''} per euro.`
          : 'These are European (Cardmarket) prices in euros. The dollar conversion is not available right now, so no chart is drawn.'}
      </Text>
    </View>
  );
}
