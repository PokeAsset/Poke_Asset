import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { colors } from './theme';
import { Chip, Panel } from './ui';
import { track } from './analytics';
import { findShop, mapsLink, partnerShops, safeWebsite, upcomingEvents } from './shops';

const KEY = 'pokeasset.shop';

const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const prettyDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const open = (url: string) => Linking.openURL(url).catch(() => {});

/**
 * Home screen card for partner shops. A link like https://YOUR-SITE/?shop=<slug> shows that shop's card
 * ("Recommended by ..."), and the device remembers it. Real partner shops are also listed below the card.
 */
export default function ShopCard() {
  const [slug, setSlug] = useState<string | null>(null);

  useEffect(() => {
    let fromUrl = '';
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        fromUrl = (new URLSearchParams(window.location.search).get('shop') ?? '').toLowerCase();
      }
    } catch {
      // no URL available
    }
    if (fromUrl && findShop(fromUrl)) {
      setSlug(fromUrl);
      AsyncStorage.setItem(KEY, fromUrl).catch(() => {});
      track('shop_open', `shop:${fromUrl}`);
      return;
    }
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v && findShop(v)) setSlug(v);
      })
      .catch(() => {});
  }, []);

  const pick = (s: string) => {
    setSlug(s);
    AsyncStorage.setItem(KEY, s).catch(() => {});
    track('shop_open', `shop:${s}`);
  };
  const hide = () => {
    setSlug(null);
    AsyncStorage.removeItem(KEY).catch(() => {});
  };

  const shop = findShop(slug);
  const others = partnerShops().filter((s) => s.slug !== shop?.slug);
  if (!shop && others.length === 0) return null;

  const site = shop ? safeWebsite(shop.website) : undefined;
  const events = shop ? upcomingEvents(shop, today()) : [];
  const place = shop ? [shop.address, shop.city].filter(Boolean).join(', ') : '';

  return (
    <>
      {shop ? (
        <Panel border={colors.gold} style={{ gap: 10 }}>
          <Text style={{ color: colors.gold, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>RECOMMENDED BY</Text>
          <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>{shop.name}</Text>
          {place ? <Text style={{ color: colors.muted, fontSize: 16 }}>{place}</Text> : null}
          {shop.blurb ? <Text style={{ color: colors.text, fontSize: 16 }}>{shop.blurb}</Text> : null}
          {events.length ? (
            <View style={{ gap: 4 }}>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Upcoming</Text>
              {events.map((e) => (
                <Text key={e.date + e.title} style={{ color: colors.text, fontSize: 16 }}>
                  • {prettyDate(e.date)}: {e.title}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {site ? <Chip label="Shop website" onPress={() => open(site)} /> : null}
            {place ? <Chip label="Directions" onPress={() => open(mapsLink(shop))} /> : null}
            <Chip label="Hide" onPress={hide} />
          </View>
        </Panel>
      ) : null}
      {others.length ? (
        <Panel style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Local shops using PokéAsset</Text>
          {others.map((s) => (
            <Pressable key={s.slug} onPress={() => pick(s.slug)}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{s.name}</Text>
              {s.city ? <Text style={{ color: colors.muted }}>{s.city}</Text> : null}
            </Pressable>
          ))}
        </Panel>
      ) : null}
    </>
  );
}
