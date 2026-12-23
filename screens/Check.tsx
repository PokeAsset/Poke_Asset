import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, Chip, Loading, PageHead, Panel, Screen, SearchBox } from '../ui';
import { cardTcgplayerUrl, formatDate, formatMoney, priceAge, priceDetail, variantList } from '../api';
import { EBAY_DISCLOSURE, ebaySearchUrl } from '../server';
import { track } from '../analytics';
import { Card, Condition } from '../types';
import { CONDITIONS, BoxItem, addItem, itemId, printingHint, rate, sellQuery } from '../shoebox';
import { SCAM_TIPS, checkOffer, priceTiers } from '../offer';
import { useBox } from '../shoeboxStore';
import { useCardSearch } from './Home';

const open = (url: string) => Linking.openURL(url).catch(() => {});
const toNum = (s: string): number | null => {
  const t = s.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return isNaN(n) || n < 0 ? null : n;
};

const kindColor = (k: string) => (k === 'verylow' ? colors.red : k === 'low' ? colors.amber : k === 'high' ? colors.gold : colors.text);

/** Red-to-green bar with a marker at offer / value (0% to 120%). */
function Gauge({ ratio, color, label }: { ratio: number; color: string; label: string }) {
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

export default function Check() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const search = useCardSearch();
  const [, updateBox] = useBox();
  const [card, setCard] = useState<Card | null>(null);
  const [cond, setCond] = useState<Condition>('Near Mint');
  const [variant, setVariant] = useState<string | undefined>(undefined);
  const [offerText, setOfferText] = useState('');
  const [added, setAdded] = useState(false);

  useEffect(() => {
    track('price_check_open', 'Check');
  }, []);

  // A card sent here from Scan.
  const sent: Card | undefined = route.params?.card;
  useEffect(() => {
    if (sent) {
      setCard(sent);
      setVariant(undefined);
      setOfferText('');
      setAdded(false);
      nav.setParams({ card: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sent?.id]);

  const pick = (c: Card) => {
    setCard(c);
    setVariant(undefined);
    setOfferText('');
    setAdded(false);
    search.setText('');
    track('price_check_card', 'Check');
  };

  const item: BoxItem | null = useMemo(
    () => (card ? { id: itemId(card, cond, variant), card, qty: 1, condition: cond, variant } : null),
    [card, cond, variant],
  );
  const r = useMemo(() => (item ? rate(item) : null), [item]);
  const detail = card ? priceDetail(card, variant) : null;
  const age = card ? priceAge(card.tcgplayer?.updatedAt) : null;
  const printings = card ? variantList(card).filter((v) => v.market != null) : [];
  const offer = toNum(offerText);
  const result = r && r.unit != null && offer != null ? checkOffer(offer, r.unit) : null;
  const tiers = r && r.unit != null ? priceTiers(r.unit) : null;

  return (
    <Screen>
      <PageHead
        eyebrow="Price check"
        title="Is the price fair?"
        text="Find your card to see what it's worth. Then type in what someone is offering you, and we'll tell you if it's a good deal or a lowball."
      />

      <Panel style={{ gap: 12 }}>
        <SearchBox large value={search.text} onChangeText={search.setText} placeholder="Card name, set, or the number on the card" />
        <Text style={{ color: colors.muted }}>
          Not sure what the card is? The name is at the top and the number is at the bottom, like 025/165. Or use Scan.
        </Text>
        {search.text.trim() ? (
          <View style={{ gap: 6 }}>
            {search.busy ? <Loading /> : null}
            {search.error ? <Text style={{ color: colors.red }}>{search.error}</Text> : null}
            {!search.busy && !search.error && search.results.length === 0 ? (
              <Text style={{ color: colors.muted }}>No cards match that. Try the card name alone.</Text>
            ) : null}
            {search.results.slice(0, 12).map((c) => (
              <Btn key={c.id} label={`${c.name} · ${c.set.name} #${c.number}`} onPress={() => pick(c)} />
            ))}
          </View>
        ) : null}
      </Panel>

      {card && r ? (
        <>
          <Panel border={colors.gold} style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Image source={{ uri: card.images.small }} style={{ width: 84, height: 117, borderRadius: 6 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{card.name}</Text>
                <Text style={{ color: colors.muted }}>{card.set.name} · #{card.number}{card.rarity ? ` · ${card.rarity}` : ''}</Text>
                <Text style={{ color: colors.gold, letterSpacing: 3, fontWeight: '700', fontSize: 12, marginTop: 6 }}>ESTIMATED VALUE</Text>
                <Text style={{ color: colors.text, fontSize: 34, fontWeight: '800' }}>{r.unit == null ? 'No price yet' : formatMoney(r.unit)}</Text>
              </View>
            </View>

            {r.unit != null && detail ? (
              <View style={{ gap: 4 }}>
                {detail.low != null && detail.high != null ? (
                  <Text style={{ color: colors.text }}>Recent market range for this printing (Near Mint): {formatMoney(detail.low)} to {formatMoney(detail.high)}</Text>
                ) : null}
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  TCGplayer market price {formatMoney(r.market)} (Near Mint), lowered for condition by a rule of thumb.
                  {card.tcgplayer?.updatedAt ? ` Price from ${formatDate(card.tcgplayer.updatedAt)}${age?.stale ? ' (older than a week)' : ''}.` : ''}
                </Text>
                {r.net != null ? (
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    Selling it yourself on eBay you would keep about {formatMoney(r.net)} after fees, before shipping.
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text style={{ color: colors.muted }}>
                We don't have a price for this card yet. Look at its eBay listings and TCGplayer page below before you agree to anything.
              </Text>
            )}

            {tiers ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: colors.green }}>
                  <Text style={{ color: colors.green, fontWeight: '700', fontSize: 13 }}>Good price: {formatMoney(tiers.good)}+</Text>
                </View>
                <View style={{ borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: colors.amber }}>
                  <Text style={{ color: colors.amber, fontWeight: '700', fontSize: 13 }}>Fair price: {formatMoney(tiers.fair)}+</Text>
                </View>
                <View style={{ borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: colors.red }}>
                  <Text style={{ color: colors.red, fontWeight: '700', fontSize: 13 }}>Lowball: under {formatMoney(tiers.lowball)}</Text>
                </View>
              </View>
            ) : null}

            <Text style={{ color: colors.muted, fontWeight: '700' }}>Condition</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CONDITIONS.map((k) => (
                <Chip key={k} label={k} active={cond === k} onPress={() => setCond(k)} />
              ))}
            </View>
            {printings.length > 1 && item ? (
              <>
                <Text style={{ color: colors.muted, fontWeight: '700' }}>Printing (holo, reverse holo, etc.)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {printings.map((v) => (
                    <Chip key={v.key} label={`${v.label} · ${formatMoney(v.market)}`} active={variant === v.key} onPress={() => setVariant(v.key)} />
                  ))}
                </View>
                {printingHint(item) ? <Text style={{ color: colors.amber, fontSize: 13 }}>{printingHint(item)}</Text> : null}
              </>
            ) : null}
          </Panel>

          <Panel style={{ gap: 10 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Someone made you an offer?</Text>
            <TextInput
              value={offerText}
              onChangeText={setOfferText}
              keyboardType="decimal-pad"
              placeholder="Offer in dollars, like 25"
              placeholderTextColor={colors.muted}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 18 }}
            />
            {r.unit == null && offerText ? (
              <Text style={{ color: colors.muted }}>We need a price for the card before we can judge an offer.</Text>
            ) : null}
            {result ? <Gauge ratio={result.ratio} color={kindColor(result.kind)} label={result.headline} /> : null}
            {result ? (
              <View style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: kindColor(result.kind), paddingLeft: 12 }}>
                <Text style={{ color: kindColor(result.kind), fontWeight: '800', fontSize: 18 }}>{result.headline}</Text>
                <Text style={{ color: colors.text }}>{result.text}</Text>
              </View>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              A guide, not a guarantee. Shops need to make a profit, so they usually pay less than market, and a private buyer can pay more or less. Always compare before you accept.
            </Text>
          </Panel>

          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn icon="pricetags-outline" label="See eBay listings" onPress={() => open(ebaySearchUrl(sellQuery(card)))} />
            <Btn icon="open-outline" label="TCGplayer page" onPress={() => open(cardTcgplayerUrl(card))} />
            <Btn icon="location-outline" label="Where to sell" onPress={() => nav.navigate('Tabs', { screen: 'Sell' })} />
            <Btn
              icon="archive-outline"
              label={added ? 'Added to your box' : 'Add to my box'}
              onPress={() => {
                updateBox((p) => addItem(p, card, cond, variant));
                setAdded(true);
              }}
            />
          </View>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{EBAY_DISCLOSURE}</Text>
        </>
      ) : null}

      <Panel style={{ gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>How to avoid getting scammed</Text>
        {SCAM_TIPS.map((t) => (
          <Text key={t} style={{ color: colors.text }}>• {t}</Text>
        ))}
      </Panel>
    </Screen>
  );
}
