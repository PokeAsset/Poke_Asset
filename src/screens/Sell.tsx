import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, PageHead, Panel, Screen } from '../ui';
import { track } from '../analytics';
import { PLATFORMS } from '../seller';
import { SCAM_TIPS } from '../offer';
import { mapsLink, partnerShops, safeWebsite } from '../shops';
import { NearbyShop, closeLabel, isZip, nearbyShops } from '../nearby';
import { LocalShopsList } from '../PriceBits';

const ZIP_KEY = 'pokeasset.zip';
const open = (url: string) => Linking.openURL(url).catch(() => {});
const ebay = PLATFORMS.find((p) => p.id === 'ebay')!;
const tcg = PLATFORMS.find((p) => p.id === 'tcg')!;

export default function Sell() {
  const nav = useNavigation<any>();
  const [zip, setZip] = useState('');

  useEffect(() => {
    track('where_to_sell_open', 'Sell');
    AsyncStorage.getItem(ZIP_KEY)
      .then((v) => {
        if (v && isZip(v)) setZip(v);
      })
      .catch(() => {});
  }, []);

  const onZip = (t: string) => {
    const clean = t.replace(/\D/g, '').slice(0, 5);
    setZip(clean);
    if (isZip(clean)) AsyncStorage.setItem(ZIP_KEY, clean).catch(() => {});
  };

  const shops = useMemo(() => nearbyShops(partnerShops() as NearbyShop[], zip), [zip]);
  const valid = isZip(zip);

  return (
    <Screen>
      <PageHead
        eyebrow="Where to sell"
        title="Choose where to sell"
        text="Each place has a trade-off between price, speed and effort. Here is how they compare, and the shops near you."
      />

      <Panel style={{ gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Sell online</Text>
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>eBay</Text>
          <Text style={{ color: colors.muted }}>
            The biggest audience, so it often brings the best price, but it takes time and you have to ship. Fees at last check: {ebay.commissionPct}% of the sale plus ${ebay.fixedLow.toFixed(2)} to ${ebay.fixedHigh.toFixed(2)} per order. Check eBay for the current numbers.
          </Text>
          <Btn icon="cash-outline" label="Start selling on eBay" onPress={() => open('https://www.ebay.com/sl/sell')} />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>TCGplayer</Text>
          <Text style={{ color: colors.muted }}>
            Buyers there are collectors who know card prices, which suits single cards worth a few dollars or more. Fees at last check: about {tcg.commissionPct}% commission plus {tcg.processingPct}% and ${tcg.fixedLow.toFixed(2)} payment fee on standard seller levels. Check their site for the current numbers.
          </Text>
          <Btn icon="open-outline" label="TCGplayer seller site" onPress={() => open('https://seller.tcgplayer.com/')} />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>A local card shop</Text>
          <Text style={{ color: colors.muted }}>
            Fast cash with no shipping, but shops pay less than market because they have to resell the card. Ask what percent of market they pay, and get a second quote.
          </Text>
        </View>
      </Panel>

      <Panel style={{ gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Shops near you</Text>
        <TextInput
          value={zip}
          onChangeText={onZip}
          keyboardType="number-pad"
          maxLength={5}
          placeholder="Your 5-digit ZIP code"
          placeholderTextColor={colors.muted}
          style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 18 }}
        />
        <Text style={{ color: colors.muted, fontSize: 13 }}>Your ZIP code stays on this device. It is not sent anywhere.</Text>
        {!valid ? (
          <Text style={{ color: colors.muted }}>Type your ZIP code to see shops near you.</Text>
        ) : (
          <>
            {shops.length === 0 ? (
              <Text style={{ color: colors.text }}>
                No PokéAsset partner shops are listed near you yet. Shops from the map are listed below:
              </Text>
            ) : (
              <View style={{ gap: 12 }}>
                {shops.map(({ shop, score }) => {
                  const site = safeWebsite(shop.website);
                  const place = [shop.address, shop.city].filter(Boolean).join(', ');
                  const close = closeLabel(score);
                  return (
                    <View key={shop.slug} style={{ gap: 3 }}>
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>{shop.name}</Text>
                      {place ? <Text style={{ color: colors.muted }}>{place}</Text> : null}
                      <Text style={{ color: colors.muted, fontSize: 13 }}>
                        {[shop.buysCards ? 'Buys cards' : 'Ask if they buy cards', close].filter(Boolean).join(' · ')}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                        {site ? <Btn label="Website" onPress={() => open(site)} /> : null}
                        {place ? <Btn label="Directions" onPress={() => open(mapsLink(shop))} /> : null}
                      </View>
                    </View>
                  );
                })}
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  Shops are ordered by how similar their ZIP code is to yours. That is a rough guide, not a driving distance.
                </Text>
              </View>
            )}
          </>
        )}
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          Typical card shop payouts: about 50 to 60 percent of market in cash today, or 70 to 80 percent in store credit. Every shop sets its own rates, so ask.
        </Text>
        <LocalShopsList zip={zip} />
        <Btn icon="storefront-outline" label="Shop owner? Ask to be listed" onPress={() => nav.navigate('Feedback', { from: 'Sell' })} />
      </Panel>

      <Panel style={{ gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Stay safe when you sell</Text>
        {SCAM_TIPS.map((t) => (
          <Text key={t} style={{ color: colors.text }}>• {t}</Text>
        ))}
        <Btn icon="pricetag-outline" label="Check a price first" onPress={() => nav.navigate('Tabs', { screen: 'Check' })} />
        <Btn icon="shield-checkmark-outline" label="Scam check a buyer's message" onPress={() => nav.navigate('ScamCheck')} />
      </Panel>
    </Screen>
  );
}
