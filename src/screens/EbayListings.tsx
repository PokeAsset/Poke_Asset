import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { colors, radius } from '../theme';
import { Btn, Chip, Empty, Loading, PageHead, Panel, Screen, SearchBox, Segmented, Select } from '../ui';
import { EBAY_DISCLOSURE, EbayItem, epnLink, searchEbay } from '../server';
import { formatMoney } from '../api';
import { useStore } from '../store';
import { timeLeft } from '../deals';
import { FeedDeal, loadBestDeals } from '../ebayFeed';

const SORTS: Record<string, string> = {
  'Best match': 'best',
  'Price: low to high': 'price-low',
  'Price: high to low': 'price-high',
  'Newest': 'newest',
};

const money = (n: number | null, cur: string | null) => (n == null ? 'See eBay' : cur && cur !== 'USD' ? `${n.toFixed(2)} ${cur}` : formatMoney(n));

function Photo({ uri, style }: { uri: string | null; style: object }) {
  const [bad, setBad] = useState(false);
  return uri && !bad ? (
    <Image source={{ uri }} style={style} resizeMode="contain" onError={() => setBad(true)} />
  ) : (
    <View style={[style, { backgroundColor: colors.tintSlot }]} />
  );
}

/** Pokémon listings from eBay. Tap one to see its photo and price, with a link at the bottom to the real listing on eBay. */
const FEEDS: Record<string, { q: string; sort: string; type: 'all' | 'cards'; buy?: 'auction' | 'bin' }> = {
  'Just listed': { q: 'cards', sort: 'newest', type: 'cards', buy: 'bin' },
  'Auctions ending soon': { q: 'cards', sort: 'ending', type: 'cards', buy: 'auction' },
  'Graded (PSA 10)': { q: 'PSA 10', sort: 'best', type: 'cards', buy: 'bin' },
  'Sealed products': { q: 'booster box', sort: 'best', type: 'all', buy: 'bin' },
};

export default function EbayListings({ route }: any) {
  const { wishlist } = useStore();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('Cards');
  const [sort, setSort] = useState('Best match');
  const [items, setItems] = useState<EbayItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<EbayItem | null>(null);
  const [searched, setSearched] = useState(false);
  const [feed, setFeed] = useState('Just listed');
  const [deals, setDeals] = useState<FeedDeal[]>([]);
  const [dealsBusy, setDealsBusy] = useState(false);
  const started = useRef(false);

  const loadFeed = useCallback(async (name: string) => {
    const f = FEEDS[name];
    setBusy(true);
    setError('');
    setSearched(false);
    try {
      const r = await searchEbay(f.q, f.sort, f.type, 0, { buy: f.buy, limit: 24 });
      setItems(r.items);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load eBay listings.');
      setItems(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const run = async (nextSort = sort, nextKind = kind, text = q) => {
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    setPicked(null);
    setSearched(true);
    try {
      const r = await searchEbay(text.trim(), SORTS[nextSort], nextKind === 'Cards' ? 'cards' : 'all');
      setItems(r.items);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load eBay listings.');
      setItems(null);
    } finally {
      setBusy(false);
    }
  };

  // Open with real listings (and the best deals) instead of a blank screen.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const incoming = route?.params?.q;
    if (incoming) {
      setQ(String(incoming));
      run(sort, 'All Pokémon', String(incoming));
    } else {
      loadFeed(feed);
    }
    setDealsBusy(true);
    loadBestDeals(wishlist.map((w) => w.card), (d) => setDeals(d))
      .then(setDeals)
      .catch(() => {})
      .finally(() => setDealsBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // arriving from a sealed product or card with a search term
  useEffect(() => {
    const incoming = route?.params?.q;
    if (incoming && started.current && String(incoming) !== q) {
      setQ(String(incoming));
      setKind('All Pokémon');
      run(sort, 'All Pokémon', String(incoming));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.q]);

  if (picked) {
    return (
      <Screen>
        <View style={{ alignSelf: 'flex-start' }}>
          <Btn icon="arrow-back" label="Back to results" onPress={() => setPicked(null)} />
        </View>
        <Panel style={{ gap: 14 }}>
          <Photo uri={picked.image} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.md }} />
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', lineHeight: 27 }}>{picked.title}</Text>
          <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>{money(picked.price, picked.currency)}</Text>
          <Text style={{ color: colors.muted, lineHeight: 22 }}>
            {[
              picked.condition,
              picked.shipping != null ? (picked.shipping === 0 ? 'Free shipping' : `+ ${formatMoney(picked.shipping)} shipping`) : null,
              picked.buyingOptions.includes('AUCTION') ? `Auction${picked.bids != null ? ` · ${picked.bids} bid${picked.bids === 1 ? '' : 's'}` : ''}${picked.endsAt ? ` · ${timeLeft(picked.endsAt)}` : ''}` : picked.buyingOptions.includes('FIXED_PRICE') ? 'Buy It Now' : null,
              picked.seller ? `Seller: ${picked.seller}${picked.sellerFeedback ? ` (${picked.sellerFeedback}% positive)` : ''}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Btn kind="gold" icon="open-outline" label="View this listing on eBay" onPress={() => Linking.openURL(epnLink(picked.url, 'pokeasset-listing')).catch(() => {})} />
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            This is eBay's listing, not a PokéAsset sale. You buy on eBay; PokéAsset does not handle payment. Price and availability can change, so check the eBay page. {EBAY_DISCLOSURE}
          </Text>
        </Panel>
      </Screen>
    );
  }

  return (
    <Screen>
      <PageHead eyebrow="eBay" title="eBay listings" text="Pokémon listings from eBay. Tap one to see its photo and price, then open the real listing on eBay." />
      <SearchBox value={q} onChangeText={setQ} placeholder="e.g. Charizard ex, Elite Trainer Box…" />
      <Segmented options={['Cards', 'All Pokémon']} value={kind} onChange={(v) => { setKind(v); if (searched) run(sort, v); }} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 170 }}>
          <Select value={sort} options={Object.keys(SORTS)} onChange={(v) => { setSort(v); if (searched) run(v); }} />
        </View>
        <Btn kind="gold" icon="search" label={busy ? 'Searching…' : 'Search eBay'} disabled={busy || !q.trim()} onPress={() => run()} />
      </View>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{EBAY_DISCLOSURE}</Text>

      {!searched && (deals.length > 0 || dealsBusy) ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>Best deals right now</Text>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
            Buy It Now listings priced below the card's market price. A low price can mean wear or a bad listing, so read the listing first.
          </Text>
          {deals.length === 0 ? <Loading /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {deals.map((d) => (
              <Pressable key={d.item.id} onPress={() => setPicked(d.item)} style={{ width: 168, gap: 6 }}>
                <View>
                  <Photo uri={d.item.image} style={{ width: 168, height: 168, borderRadius: 10 }} />
                  <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: colors.green, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                    <Text style={{ color: '#06160f', fontWeight: '800', fontSize: 12 }}>{Math.round(d.belowPct * 100)}% below</Text>
                  </View>
                  {d.wishlist ? (
                    <View style={{ position: 'absolute', bottom: 8, left: 8, backgroundColor: colors.amber, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                      <Text style={{ color: '#1a1405', fontWeight: '800', fontSize: 11 }}>On your wishlist</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }} numberOfLines={2}>{d.item.title}</Text>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>
                  {formatMoney(d.total)}
                  <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{'  '}market {formatMoney(d.market)}</Text>
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {!searched ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.keys(FEEDS).map((f) => (
              <Chip key={f} label={f} active={feed === f} onPress={() => { setFeed(f); loadFeed(f); }} />
            ))}
          </View>
        </View>
      ) : (
        <View style={{ alignSelf: 'flex-start' }}>
          <Btn icon="close" label="Clear search" onPress={() => { setQ(''); setPicked(null); loadFeed(feed); }} />
        </View>
      )}

      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}
      {!busy && items && items.length === 0 ? <Empty icon="search-outline" text="No eBay listings found. Try different words." /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between' }}>
        {(items ?? []).map((it) => (
          <Pressable key={it.id} onPress={() => setPicked(it)} style={{ width: '48.5%', gap: 6 }}>
            <Photo uri={it.image} style={{ width: '100%', aspectRatio: 1, borderRadius: 10 }} />
            <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>{it.title}</Text>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{money(it.price, it.currency)}</Text>
            {it.endsAt && it.buyingOptions.includes('AUCTION') ? (
              <Text style={{ color: colors.amber, fontSize: 12, fontWeight: '700' }}>{timeLeft(it.endsAt)}{it.bids != null ? ` · ${it.bids} bid${it.bids === 1 ? '' : 's'}` : ''}</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
