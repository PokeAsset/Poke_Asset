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
import { SCAM_TIPS, checkOffer } from '../offer';
import { PlacesToSell } from '../PlacesToSell';
import { AskingBox, AuthPanel, Gauge, ListingPanel, SoldButton, TierPills, VintagePanel } from '../PriceBits';
import { cardSummaryText, shareText } from '../share';
import { notify } from '../ui';
import { useBox } from '../shoeboxStore';
import { useCardSearch } from './Home';

const open = (url: string) => Linking.openURL(url).catch(() => {});
const toNum = (s: string): number | null => {
  const t = s.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return isNaN(n) || n < 0 ? null : n;
};

const kindColor = (k: string) => (k === 'verylow' || k === 'low' ? colors.red : k === 'fair' ? colors.amber : k === 'high' ? colors.gold : colors.green);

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

  return (
    <Screen>
      <PageHead
        eyebrow="Price check"
        title="Is an offer fair?"
        text="Check if someone is trying to lowball you. Find your card, then type the offer."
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

            {r.unit != null ? <TierPills value={r.unit} /> : <AskingBox card={card} />}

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

          <VintagePanel card={card} />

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

          {r.unit != null ? <PlacesToSell price={r.unit} condition={cond} cardName={card.name} onFindShops={() => nav.navigate('Sell')} /> : null}
          {r.unit != null ? <ListingPanel card={card} condition={cond} value={r.unit} printing={printings.find((v) => v.key === variant)?.label} offer={offer} /> : null}
          <AuthPanel />

          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <SoldButton card={card} />
            {r.unit != null ? (
              <Btn
                icon="share-outline"
                label="Share this price"
                onPress={async () => {
                  const out = await shareText('Card price', cardSummaryText(card.name, card.set.name, card.number, cond, r.unit as number));
                  if (out === 'copied') notify('Copied', 'The price summary is copied. Paste it into a message.');
                  else if (out === 'failed') notify('Could not share', 'Try again in your browser.');
                }}
              />
            ) : null}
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

      <Btn icon="shield-checkmark-outline" label="Got a message from the buyer? Scam check" onPress={() => nav.navigate('ScamCheck')} />
      <Panel style={{ gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>How to avoid getting scammed</Text>
        {SCAM_TIPS.map((t) => (
          <Text key={t} style={{ color: colors.text }}>• {t}</Text>
        ))}
      </Panel>
    </Screen>
  );
}
