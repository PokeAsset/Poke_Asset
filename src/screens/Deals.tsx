import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { colors, radius } from '../theme';
import { Btn, Loading, PageHead, Panel, Screen, SearchBox } from '../ui';
import { useStore } from '../store';
import { formatMoney, marketPrice } from '../api';
import { EBAY_DISCLOSURE, EbayItem, ebaySearchUrl, epnLink, searchEbay } from '../server';
import { Deal, findDeals, timeLeft } from '../deals';
import { FeedDeal, loadBestDeals, loadEndingSoon } from '../ebayFeed';
import { Card } from '../types';
import { CardRow } from './CardDetail';
import { useCardSearch } from './Home';
import FlipFinder from '../FlipFinder';

type Result = { card: Card; market: number | null; deals: Deal[]; note?: string };

const queryFor = (c: Card) => `${c.name} ${String(c.number ?? '').split('/')[0]}`.trim();

async function lookup(card: Card): Promise<Result> {
  const market = marketPrice(card);
  if (market == null) return { card, market, deals: [], note: 'This card has no market price yet, so there is nothing to compare against.' };
  const r = await searchEbay(queryFor(card), 'best', 'cards');
  return { card, market, deals: findDeals(r.items, card, market) };
}

/** Listings on eBay that cost less than the card's market price. */
export default function Deals() {
  const s = useCardSearch();
  const { wishlist } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [feed, setFeed] = useState<FeedDeal[]>([]);
  const [feedBusy, setFeedBusy] = useState(true);
  const [feedError, setFeedError] = useState('');
  const [ending, setEnding] = useState<EbayItem[]>([]);
  const [endingBusy, setEndingBusy] = useState(true);
  const [endingError, setEndingError] = useState('');
  const [, tick] = useState(0);
  const started = useRef(false);

  // Open with every current good deal and the auctions that end soonest, no search needed.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    loadBestDeals(wishlist.map((w) => w.card), (d) => setFeed(d), { cards: 10, per: 5 })
      .then(setFeed)
      .catch((e: any) => setFeedError(e?.notConfigured ? 'eBay listings are not switched on for this app yet.' : e?.message ?? 'Could not load deals.'))
      .finally(() => setFeedBusy(false));
    loadEndingSoon()
      .then(setEnding)
      .catch((e: any) => setEndingError(e?.notConfigured ? '' : e?.message ?? 'Could not load auctions.'))
      .finally(() => setEndingBusy(false));
    const t = setInterval(() => tick((n) => n + 1), 30000); // keep the countdowns moving
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (cards: Card[]) => {
    setBusy(true);
    setError('');
    setSetup(false);
    setResults([]);
    try {
      const out: Result[] = [];
      for (const c of cards) {
        out.push(await lookup(c));
        setResults([...out]);
        if (cards.length > 1) await new Promise((ok) => setTimeout(ok, 700));
      }
    } catch (e: any) {
      if (e?.notConfigured) setSetup(true);
      else setError(e?.message ?? 'Could not load eBay listings.');
    } finally {
      setBusy(false);
    }
  };

  const open = (d: Deal) => Linking.openURL(epnLink(d.item.url, 'pokeasset-deal')).catch(() => {});

  return (
    <Screen>
      <PageHead
        eyebrow="Community"
        title="Deal finder"
        text="Finds single, raw, Buy It Now eBay listings priced below a card's market price. A low price can mean wear, damage or a bad listing, so read the listing before you buy."
      />
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>Best deals right now</Text>
      {feedBusy && feed.length === 0 ? <Loading /> : null}
      {feedError ? <Text style={{ color: colors.red, lineHeight: 22 }}>{feedError}</Text> : null}
      {!feedBusy && !feedError && feed.length === 0 ? (
        <Text style={{ color: colors.muted, lineHeight: 21 }}>No listings under market price found right now. Check back soon, or search a card below.</Text>
      ) : null}
      {feed.map((d) => (
        <Pressable key={d.item.id} onPress={() => Linking.openURL(epnLink(d.item.url, 'pokeasset-deal')).catch(() => {})} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.md, padding: 10 }}>
          {d.item.image ? <Image source={{ uri: d.item.image }} style={{ width: 72, height: 72, borderRadius: 8 }} resizeMode="contain" /> : <View style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: colors.tintSlot }} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>{d.item.title}</Text>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              {formatMoney(d.total)}
              <Text style={{ color: colors.green, fontWeight: '700', fontSize: 13 }}>{'  '}{Math.round(d.belowPct * 100)}% below</Text>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{'  '}market {formatMoney(d.market)}</Text>
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              {d.wishlist ? 'On your wishlist · ' : ''}{d.item.condition ?? 'Condition on eBay'}{d.item.shipping ? ` · incl. ${formatMoney(d.item.shipping)} shipping` : ''}
            </Text>
          </View>
        </Pressable>
      ))}

      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 8 }}>Ending soon</Text>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
        Auctions that end next. The price is the current bid and can still go up. Bidding is on eBay.
      </Text>
      {endingBusy ? <Loading /> : null}
      {endingError ? <Text style={{ color: colors.red, lineHeight: 22 }}>{endingError}</Text> : null}
      {ending.map((it) => (
        <Pressable key={it.id} onPress={() => Linking.openURL(epnLink(it.url, 'pokeasset-ending')).catch(() => {})} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.md, padding: 10 }}>
          {it.image ? <Image source={{ uri: it.image }} style={{ width: 72, height: 72, borderRadius: 8 }} resizeMode="contain" /> : <View style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: colors.tintSlot }} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>{it.title}</Text>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
              {it.price != null ? formatMoney(it.price) : '—'}
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{'  '}current bid{it.bids != null ? ` · ${it.bids} bid${it.bids === 1 ? '' : 's'}` : ''}</Text>
            </Text>
            <Text style={{ color: colors.amber, fontWeight: '800', fontSize: 13 }}>{timeLeft(it.endsAt)}</Text>
          </View>
        </Pressable>
      ))}

      <FlipFinder />

      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 8 }}>Check a specific card</Text>
      <SearchBox value={s.text} onChangeText={s.setText} placeholder="Find a card to check…" />
      {s.error ? <Text style={{ color: colors.red }}>{s.error}</Text> : null}
      {s.results.length > 0 ? (
        <Panel>
          {s.results.slice(0, 6).map((c) => (
            <CardRow key={c.id} card={c} onPress={() => { s.setText(''); run([c]); }} />
          ))}
        </Panel>
      ) : null}
      <Btn
        icon="heart-outline"
        label={wishlist.length ? `Check my wishlist (first ${Math.min(5, wishlist.length)})` : 'Your wishlist is empty'}
        disabled={busy || wishlist.length === 0}
        onPress={() => run(wishlist.slice(0, 5).map((w) => w.card))}
      />
      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}
      {setup ? (
        <Panel style={{ gap: 8 }}>
          <Text style={{ color: colors.text, lineHeight: 22 }}>eBay listings are not switched on for this app yet, so the deal finder cannot search them. You can still search eBay yourself:</Text>
          <Btn icon="open-outline" label="Search eBay" onPress={() => Linking.openURL(ebaySearchUrl(s.text || 'pokemon cards')).catch(() => {})} />
        </Panel>
      ) : null}
      {results.map((r) => (
        <Panel key={r.card.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Image source={{ uri: r.card.images.small }} style={{ width: 48, height: 67, borderRadius: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>{r.card.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>#{r.card.number} · {r.card.set.name}</Text>
              <Text style={{ color: colors.text }}>Market {formatMoney(r.market)}</Text>
            </View>
          </View>
          {r.note ? <Text style={{ color: colors.muted }}>{r.note}</Text> : null}
          {!r.note && r.deals.length === 0 ? <Text style={{ color: colors.muted, lineHeight: 21 }}>No listings under market price found right now.</Text> : null}
          {r.deals.slice(0, 8).map((d) => (
            <Pressable key={d.item.id} onPress={() => open(d)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
              {d.item.image ? <Image source={{ uri: d.item.image }} style={{ width: 64, height: 64, borderRadius: 8 }} resizeMode="contain" /> : <View style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.tintSlot }} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.text }} numberOfLines={2}>{d.item.title}</Text>
                <Text style={{ color: colors.text, fontWeight: '800' }}>
                  {formatMoney(d.total)}
                  <Text style={{ color: colors.green, fontWeight: '700', fontSize: 13 }}>{'  '}{Math.round(d.belowPct * 100)}% below market</Text>
                </Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {d.item.condition ?? 'Condition on eBay'}{d.item.shipping ? ` · incl. ${formatMoney(d.item.shipping)} shipping` : ''}
                </Text>
                {d.warn ? <Text style={{ color: colors.amber, fontSize: 12 }}>Unusually low. Check the photos, condition and seller carefully.</Text> : null}
              </View>
            </Pressable>
          ))}
          <Btn icon="open-outline" label="See all on eBay" onPress={() => Linking.openURL(ebaySearchUrl(queryFor(r.card))).catch(() => {})} />
        </Panel>
      ))}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        Page version 33. Matches are found by name and card number in eBay's titles and are not guaranteed to be the exact printing. Prices are what eBay reports now. {EBAY_DISCLOSURE}
      </Text>
    </Screen>
  );
}
