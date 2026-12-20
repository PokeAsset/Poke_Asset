import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, radius, themed } from '../theme';
import { Body, Chip, Loading, Panel, Screen, SearchBox } from '../ui';
import { featuredCards, formatDate, formatMoney, formatPct, formatSigned, searchCards } from '../api';
import { combinedTotals, priceFreshness } from '../portfolio';
import { Card } from '../types';
import { useStore } from '../store';
import { CardRow, CardTile } from './CardDetail';
import ShopCard from '../ShopCard';

export function useCardSearch() {
  const [text, setText] = useState('');
  const [results, setResults] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!text.trim()) {
      setResults([]);
      setError('');
      return;
    }
    timer.current = setTimeout(async () => {
      setBusy(true);
      try {
        setResults(await searchCards(text));
        setError('');
      } catch (e: any) {
        setError(e.message ?? 'Search failed');
      } finally {
        setBusy(false);
      }
    }, 350);
  }, [text]);
  return { text, setText, results, busy, error };
}

export default function Home() {
  const nav = useNavigation<any>();
  const { recent, owned, sealed } = useStore();
  const totals = combinedTotals(owned, sealed);
  const [welcomed, setWelcomed] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem('pokeasset.welcomed').then((v) => setWelcomed(!!v)).catch(() => setWelcomed(true));
  }, []);
  const dismissWelcome = () => {
    setWelcomed(true);
    AsyncStorage.setItem('pokeasset.welcomed', '1').catch(() => {});
  };
  const copies = totals.singles.copies + totals.sealed.items;
  const search = useCardSearch();
  const [featured, setFeatured] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    featuredCards()
      .then(setFeatured)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const open = (card: Card) => nav.navigate('CardDetail', { card });

  const tool = (
    title: string,
    sub: string,
    icon: keyof typeof Ionicons.glyphMap,
    go: () => void,
    hot?: boolean,
  ) => (
    <Pressable key={title} onPress={go} style={[h.tool, hot && { borderColor: colors.tintGoldBorder }]}>
      <View style={h.toolIcon}>
        <Ionicons name={icon} size={24} color={colors.amber} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={h.toolTitle}>{title}</Text>
        <Text style={h.toolSub}>{sub}</Text>
      </View>
    </Pressable>
  );

  return (
    <Screen>
      <Panel style={{ padding: 22, gap: 16, borderRadius: radius.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <View style={h.badge}>
            <Ionicons name="sparkles-outline" size={16} color={colors.amber} />
            <Text style={h.badgeText}>CARD TERMINAL</Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 14 }}>Catalog synced from pokemontcg.io</Text>
        </View>
        <Text style={h.hero}>Start your vault.</Text>
        <Body>
          Search the full Pokémon TCG catalog, add what you own, and watch set completion and profit
          build themselves.
        </Body>
        <SearchBox
          large
          value={search.text}
          onChangeText={search.setText}
          placeholder="Search a card, set, or number"
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text style={{ color: colors.muted, fontSize: 16 }}>Try:</Text>
          {['Charizard', 'Base Set', '151', 'Umbreon'].map((t) => (
            <Chip key={t} label={t} onPress={() => search.setText(t)} />
          ))}
        </View>
      </Panel>

      <ShopCard />

      {!welcomed && owned.length + sealed.length === 0 ? (
        <Panel style={{ gap: 12 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Welcome to PokéAsset</Text>
          {[
            ['search-outline', '1. Find a card', 'Search above, or tap Scan to identify one with your camera.'],
            ['add-circle-outline', '2. Add what you own', 'Open a card and tap add. Enter what you paid to see profit and loss.'],
            ['trending-up-outline', '3. Watch it grow', 'Prices refresh automatically. Set alerts and plan the sets you want to finish.'],
          ].map(([ic, t, d]) => (
            <View key={t} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Ionicons name={ic as any} size={24} color={colors.amber} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t}</Text>
                <Text style={{ color: colors.muted }}>{d}</Text>
              </View>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Chip label="Import from a spreadsheet" onPress={() => { dismissWelcome(); nav.navigate('ImportExport'); }} />
            <Chip label="Got it" onPress={dismissWelcome} />
          </View>
        </Panel>
      ) : null}

      {owned.length + sealed.length > 0 ? (
        <Pressable onPress={() => nav.navigate('Tabs', { screen: 'Collection' })}>
          <Panel style={{ gap: 6 }}>
            <Text style={{ color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>MY PORTFOLIO</Text>
            <Text style={{ color: colors.text, fontSize: 30, fontWeight: '800' }}>{formatMoney(totals.value)}</Text>
            <Text style={{ color: totals.pnl >= 0 ? colors.amber : colors.red }}>
              {totals.pricedCost > 0
                ? `${formatSigned(totals.pnl)} (${formatPct(totals.pnlPct)}) · ${copies} items`
                : `${copies} items`}
            </Text>
            {(() => {
              const f = priceFreshness(owned);
              if (!f.oldest) return null;
              return (
                <Text style={{ color: f.stale > 0 ? colors.amber : colors.muted, fontSize: 13 }}>
                  Prices dated {formatDate(f.newest)}
                  {f.stale > 0 ? ` · ${f.stale} older than a week` : ''}
                </Text>
              );
            })()}
          </Panel>
        </Pressable>
      ) : null}

      {search.text.trim() ? (
        <Panel>
          {search.busy ? <Loading /> : null}
          {search.error ? <Text style={{ color: colors.red }}>{search.error}</Text> : null}
          {!search.busy && !search.error && search.results.length === 0 ? (
            <Text style={{ color: colors.muted }}>No cards match that search.</Text>
          ) : null}
          {search.results.map((c) => (
            <CardRow key={c.id} card={c} onPress={() => open(c)} />
          ))}
        </Panel>
      ) : (
        <>
          <Pressable onPress={() => nav.navigate('Sets')} style={[h.wide, { borderColor: colors.tintGoldBorder }]}>
            <View style={h.toolIcon}>
              <Ionicons name="layers-outline" size={26} color={colors.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={h.toolTitle}>View Pokémon card sets</Text>
              <Text style={h.toolSub}>Every era and set, with logos, cards and your progress</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </Pressable>

          <View style={h.grid}>
            {tool('Sealed products', 'Booster boxes, ETBs by set', 'cube-outline', () => nav.navigate('Sealed'))}
            {tool('Account', 'Sign in, save your collection', 'person-circle-outline', () => nav.navigate('Account'))}
            {tool('AI Assistant', 'Deals, collection, history', 'sparkles-outline', () =>
              nav.navigate('Tabs', { screen: 'Assistant' }),
            )}
            {tool('Scan a card', 'Camera or photo', 'scan-outline', () =>
              nav.navigate('Tabs', { screen: 'Scan' }), true,
            )}
            {tool('Sealed scanner', 'Identify packaging', 'barcode-outline', () =>
              nav.navigate('SealedScan'),
            )}
            {tool('PokéGrade AI', 'Estimate a grade', 'speedometer-outline', () =>
              nav.navigate('Grade'),
            )}
            {tool('Price research', 'Highest market estimates', 'trending-up-outline', () =>
              nav.navigate('Market'),
            )}
            {tool('Trade analyzer', 'Compare both sides', 'scale-outline', () =>
              nav.navigate('Trade'),
            )}
          </View>

          <Pressable onPress={() => nav.navigate('Feedback', { from: 'Home' })} style={[h.tool, { borderColor: colors.gold, borderWidth: 1.5 }]}>
            <View style={h.toolIcon}>
              <Ionicons name="chatbubble-ellipses" size={24} color={colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={h.toolTitle}>Tell me what to fix or add</Text>
              <Text style={h.toolSub}>Found a bug or have an idea? It takes 20 seconds.</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.gold} />
          </Pressable>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View>
              <Text style={h.sectionTitle}>Most valuable in the catalog</Text>
              <Text style={{ color: colors.muted, fontSize: 16, marginTop: 4 }}>
                Market estimates from TCGplayer data
              </Text>
            </View>
            <Pressable onPress={() => nav.navigate('Market')}>
              <Text style={{ color: colors.gold, fontSize: 18 }}>Explore →</Text>
            </Pressable>
          </View>
          {loading ? <Loading /> : null}
          <View style={h.cards}>
            {featured.map((c) => (
              <CardTile key={c.id} card={c} onPress={() => open(c)} />
            ))}
          </View>

          <Panel style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={h.sectionTitle}>Recent activity</Text>
              <Ionicons name="flame-outline" size={26} color={colors.amber} />
            </View>
            {recent.length === 0 ? (
              <Text style={{ color: colors.muted, fontSize: 17 }}>Nothing recorded yet.</Text>
            ) : (
              recent.slice(0, 6).map((t, i) => (
                <Text key={i} style={{ color: colors.text, fontSize: 16 }}>
                  • {t}
                </Text>
              ))
            )}
          </Panel>
        </>
      )}
      <Text style={{ color: colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: 16 }}>Created by Arya Dharminkumar Bidja</Text>
    </Screen>
  );
}

const h = themed(() => StyleSheet.create({
  hero: { color: colors.text, fontSize: 42, fontWeight: '800', letterSpacing: -1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.tintGoldBorder,
    backgroundColor: colors.tintGold,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  badgeText: { color: colors.amber, fontWeight: '700', letterSpacing: 3, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  wide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.card,
  },
  tool: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  toolIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.tintGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  toolSub: { color: colors.muted, fontSize: 14, marginTop: 2 },
  sectionTitle: { color: colors.text, fontSize: 24, fontWeight: '700' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
}));
