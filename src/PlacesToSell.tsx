import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from './theme';
import { Btn } from './ui';
import { NearbySell } from './PriceBits';
import { formatMoney } from './api';
import { ebaySoldUrl } from './fallback';
import { Place, guideFor, placesToSell } from './placesToSell';

function Logo({ id }: { id: Place['id'] }) {
  const box = { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.tintIcon, alignItems: 'center' as const, justifyContent: 'center' as const };
  if (id === 'shop') return <View style={box}><Ionicons name="storefront-outline" size={24} color={colors.text} /></View>;
  if (id === 'ebay')
    return (
      <View style={box}>
        <Text style={{ fontWeight: '800', fontSize: 15 }}>
          <Text style={{ color: '#e53238' }}>e</Text><Text style={{ color: '#0064d2' }}>b</Text><Text style={{ color: '#f5af02' }}>a</Text><Text style={{ color: '#86b817' }}>y</Text>
        </Text>
      </View>
    );
  return <View style={box}><Ionicons name="albums-outline" size={24} color={colors.gold} /></View>;
}

/** Shown after a scan, once the condition is chosen. Ranked by what the person keeps. */
export function PlacesToSell({ price, condition, cardName, places: given, footer }: { price: number; condition: string; cardName: string; places?: Place[]; footer?: string }) {
  const [open, setOpen] = useState<Place | null>(null);
  const [shopsOpen, setShopsOpen] = useState(false);
  const places = given ?? placesToSell(price);
  if (!places) return null;
  const go = (p: Place) => {
    if (p.id === 'shop') {
      setOpen(null);
      setShopsOpen(true);
    } else if (p.id === 'ebay') Linking.openURL(ebaySoldUrl(cardName)).catch(() => {});
    else Linking.openURL('https://www.tcgplayer.com/search/pokemon/product?q=' + encodeURIComponent(cardName)).catch(() => {});
  };
  const g = open ? guideFor(open.id, condition) : null;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>Places to Sell</Text>
        <Text style={{ color: colors.muted }}>Ranked by highest estimated net payout after fees & shipping.</Text>
      </View>
      {places.map((p, i) => {
        const best = i === 0;
        return (
          <View key={p.id} style={{ gap: 10, backgroundColor: colors.card ?? colors.tintIcon, borderRadius: radius.lg ?? 18, borderWidth: best ? 2 : 1, borderColor: best ? colors.green : colors.border, padding: 14 }}>
            {best ? (
              <View style={{ position: 'absolute', right: 12, top: -12, backgroundColor: colors.green, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
                <Text style={{ color: '#06241a', fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>BEST PAYOUT</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Logo id={p.id} />
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800', flex: 1 }}>{p.name}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: best ? colors.green : colors.text, fontSize: 30, fontWeight: '800' }}>
                  {formatMoney(p.net)} <Text style={{ color: colors.muted, fontSize: 14, fontWeight: '600' }}>Net Payout</Text>
                </Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>{p.line} · {p.speed}</Text>
              </View>
              <Pressable
                onPress={() => (p.id === 'shop' ? setShopsOpen(!shopsOpen) : setOpen(p))}
                style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, backgroundColor: best ? colors.orange : 'transparent', borderWidth: best ? 0 : 1, borderColor: colors.text }}
              >
                <Text style={{ color: best ? '#1a0d02' : colors.text, fontWeight: '800' }}>{p.id === 'shop' ? (shopsOpen ? 'Hide shops' : 'Find shops') : 'Sell Here'}</Text>
              </Pressable>
            </View>
            {p.id === 'shop' ? <Text style={{ color: colors.muted, fontSize: 12 }}>Typical shop cash rate (50%–65% of market value).</Text> : null}
            {p.id === 'shop' && shopsOpen ? (
              <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
                <NearbySell value={price} bare />
                <Pressable onPress={() => setOpen(p)}>
                  <Text style={{ color: colors.gold, fontWeight: '700' }}>How to sell to a card shop</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
        {footer ?? `Estimates for a ${condition} card at ${formatMoney(price)}.`} Fees and shipping change and your account may differ. Online marketplaces may issue a 1099-K if annual sales exceed IRS/state tax thresholds.
      </Text>

      <Modal visible={!!open} transparent animationType="slide" onRequestClose={() => setOpen(null)}>
        <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(null)} />
          {open && g ? (
            <View style={{ maxHeight: '88%', backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', flex: 1 }}>Sell on {open.name.replace(' (Est. Buy List)', '')}</Text>
                <Pressable onPress={() => setOpen(null)} hitSlop={10}><Ionicons name="close" size={26} color={colors.text} /></Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 12 }}>
                <View style={{ gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Payout breakdown</Text>
                  <Row label="Market price" value={formatMoney(price)} />
                  {open.id === 'shop' ? (
                    <Row label="Shop buys at about 60%" value={`-${formatMoney(price - open.net)}`} />
                  ) : (
                    <>
                      <Row label="Platform + payment fees" value={`-${formatMoney(open.fees)}`} />
                      <Row label="Shipping (estimated)" value={`-${formatMoney(open.shipping)}`} />
                    </>
                  )}
                  <View style={{ height: 1, backgroundColor: colors.border }} />
                  <Row label="Net profit" value={formatMoney(open.net)} bold color={colors.green} />
                </View>
                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Step by step</Text>
                  {g.steps.map((s, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                      <Text style={{ color: colors.gold, fontWeight: '800', width: 20 }}>{i + 1}.</Text>
                      <Text style={{ color: colors.text, flex: 1, lineHeight: 20 }}>{s}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>What to expect</Text>
                  {g.expect.map((s, i) => (
                    <Text key={i} style={{ color: colors.text, lineHeight: 20 }}>• {s}</Text>
                  ))}
                  {g.note ? <Text style={{ color: colors.muted, fontSize: 12 }}>{g.note}</Text> : null}
                </View>
                <Btn kind="gold" label={g.cta} onPress={() => go(open)} />
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function Row({ label, value, bold, color }: { label: string; value: string; bold?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: colors.muted }}>{label}</Text>
      <Text style={{ color: color ?? colors.text, fontWeight: bold ? '800' : '600', fontSize: bold ? 18 : 15 }}>{value}</Text>
    </View>
  );
}
