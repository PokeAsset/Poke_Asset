import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, Chip, Empty, PageHead, Panel, Screen } from '../ui';
import { formatMoney, marketPrice } from '../api';
import { EBAY_DISCLOSURE, epnLink, searchEbay } from '../server';
import { TargetHit, targetHits } from '../watch';
import { useStore } from '../store';
import { CardRow } from './CardDetail';

const LIVE_TTL = 15 * 60 * 1000;
let liveCache: { at: number; key: string; hits: Record<string, TargetHit[]> } | null = null;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export default function Wishlist() {
  const nav = useNavigation<any>();
  const { wishlist, removeWishlist, updateWishlist, refreshPrices, refreshing } = useStore();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const [hits, setHits] = useState<Record<string, TargetHit[]>>({});
  const [checking, setChecking] = useState(false);

  // When the page opens, look for eBay listings at or under each target price (first 5 cards with a target; remembered 15 minutes).
  const targetKey = wishlist.filter((w) => w.target != null).slice(0, 5).map((w) => `${w.card.id}:${w.target}`).join(',');
  useEffect(() => {
    if (!targetKey) {
      setHits({});
      return;
    }
    if (liveCache && liveCache.key === targetKey && Date.now() - liveCache.at < LIVE_TTL) {
      setHits(liveCache.hits);
      return;
    }
    let dead = false;
    (async () => {
      setChecking(true);
      const out: Record<string, TargetHit[]> = {};
      try {
        const list = wishlist.filter((w) => w.target != null).slice(0, 5);
        for (let i = 0; i < list.length; i++) {
          const w = list[i];
          try {
            const r = await searchEbay(`${w.card.name} ${String(w.card.number ?? '').split('/')[0]}`.trim(), 'best', 'cards', 0, { buy: 'bin', limit: 30 });
            const h = targetHits(r.items, w.card, w.target as number, marketPrice(w.card));
            if (h.length) out[w.card.id] = h;
          } catch (e: any) {
            if (i === 0) break; // eBay is not set up or rejected the call: stay quiet
          }
          if (i < list.length - 1) await wait(400);
        }
        liveCache = { at: Date.now(), key: targetKey, hits: out };
        if (!dead) setHits(out);
      } finally {
        if (!dead) setChecking(false);
      }
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const save = (key: string) => {
    if (draft.trim() === '') {
      updateWishlist(key, undefined);
    } else {
      const n = Number(draft);
      if (isNaN(n) || n <= 0) return setErr('Enter a price like 25.00, or leave it empty.');
      updateWishlist(key, n);
    }
    setErr('');
    setEditing(null);
  };

  return (
    <Screen>
      <PageHead
        eyebrow="My portfolio"
        title="Wishlist"
        text="Cards you want. Set a target price, and this page also checks eBay for listings at or under it."
      />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Btn label={refreshing ? 'Refreshing…' : 'Refresh prices'} icon="refresh" disabled={refreshing} onPress={() => refreshPrices()} />
        <Btn kind="gold" label="Add cards" icon="add" onPress={() => nav.navigate('CardDatabase')} />
      </View>
      {checking ? <Text style={{ color: colors.muted }}>Checking eBay for your targets…</Text> : null}
      <Panel>
        {wishlist.length === 0 ? (
          <Empty icon="heart-outline" text="Open any card and tap “Add to wishlist” to save it here." />
        ) : (
          wishlist.map((w) => {
            const p = marketPrice(w.card);
            const reached = w.target != null && p != null && p <= w.target;
            return (
              <View key={w.key} style={{ paddingBottom: 10 }}>
                <CardRow
                  card={w.card}
                  onPress={() => nav.navigate('CardDetail', { card: w.card })}
                  right={
                    <Pressable onPress={() => removeWishlist(w.key)}>
                      <Ionicons name="close" size={20} color={colors.muted} />
                    </Pressable>
                  }
                />
                {hits[w.card.id]?.length ? (
                  <View style={{ marginTop: 6, gap: 4 }}>
                    {hits[w.card.id].map((h) => (
                      <Pressable key={h.item.id} onPress={() => Linking.openURL(epnLink(h.item.url, 'pokeasset-target')).catch(() => {})}>
                        <Text style={{ color: colors.green, fontWeight: '700', lineHeight: 20 }}>
                          On eBay now: {formatMoney(h.total)}, at or under your target. <Text style={{ color: colors.amber }}>View listing</Text>
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {editing === w.key ? (
                  <View style={{ gap: 8, marginTop: 8 }}>
                    {p != null ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {[10, 20, 30].map((d) => (
                          <Chip key={d} label={`${d}% under market`} onPress={() => setDraft((p * (1 - d / 100)).toFixed(2))} />
                        ))}
                      </View>
                    ) : null}
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      keyboardType="decimal-pad"
                      placeholder="Target price ($)"
                      placeholderTextColor={colors.muted}
                      style={{
                        borderWidth: 1,
                        borderColor: colors.border,
                        borderRadius: radius.pill,
                        paddingHorizontal: 18,
                        paddingVertical: 12,
                        color: colors.text,
                        fontSize: 16,
                      }}
                    />
                    {err ? <Text style={{ color: colors.red }}>{err}</Text> : null}
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Btn kind="gold" label="Save" onPress={() => save(w.key)} />
                      <Btn label="Cancel" onPress={() => { setEditing(null); setErr(''); }} />
                    </View>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => {
                      setDraft(w.target != null ? String(w.target) : '');
                      setErr('');
                      setEditing(w.key);
                    }}
                  >
                    <Text style={{ color: reached ? colors.amber : colors.muted, marginTop: 6 }}>
                      {w.target == null
                        ? 'Tap to set a target price'
                        : p == null
                        ? `Target ${formatMoney(w.target)} · no current price`
                        : reached
                        ? `Target ${formatMoney(w.target)} reached — now ${formatMoney(p)}`
                        : `Target ${formatMoney(w.target)} · ${formatMoney(p - w.target)} above it`}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })
        )}
      </Panel>
      {wishlist.some((w) => w.target != null) ? (
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
          eBay is checked when you open this page, for up to 5 cards that have a target, and listings are matched by name and card number. PokéAsset cannot notify you while the app is closed. {EBAY_DISCLOSURE}
        </Text>
      ) : null}
    </Screen>
  );
}
