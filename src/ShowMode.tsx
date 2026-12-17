import React, { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, mono, radius } from './theme';
import { Btn, Chip, Panel, SearchBox } from './ui';
import { formatMoney, marketPrice, variantList } from './api';
import { CONDITION_FACTORS } from './valuePrefs';
import { OFFER_PCTS, LedgerEntry, ledgerTotals, offerFor } from './showMode';
import { useStore } from './store';
import { todayKey } from './portfolio';
import { Card, Condition } from './types';
import { useCardSearch } from './screens/Home';

const KEY = 'pokeasset.showLedger';
const CONDS: Condition[] = ['Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played'];
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** A big, fast screen for card shows and trades: search a card, pick a percentage, read the offer. Keeps a running tally. */
export default function ShowMode({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { addOwned } = useStore();
  const s = useCardSearch();
  const [card, setCard] = useState<Card | null>(null);
  const [variant, setVariant] = useState<string | undefined>(undefined);
  const [cond, setCond] = useState<Condition>('Near Mint');
  const [pct, setPct] = useState(70);
  const [custom, setCustom] = useState('');
  const [paid, setPaid] = useState('');
  const [addToCollection, setAddToCollection] = useState(true);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const j = JSON.parse(raw);
        // a ledger belongs to one day; a new day starts empty
        if (j && j.day === todayKey() && Array.isArray(j.items)) setLedger(j.items);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(KEY, JSON.stringify({ day: todayKey(), items: ledger })).catch(() => {});
  }, [ledger, loaded]);

  const variants = useMemo(() => (card ? variantList(card).filter((v) => v.market != null) : []), [card]);
  const market = card ? marketPrice(card, variant) : null;
  const factor = CONDITION_FACTORS[cond] ?? 1;
  const usePct = custom.trim() !== '' && !isNaN(Number(custom)) ? Number(custom) : pct;
  const offer = offerFor(market, factor, usePct);
  const totals = ledgerTotals(ledger);
  const amount = paid.trim() !== '' && !isNaN(Number(paid)) ? Number(paid) : offer;

  const pick = (c: Card) => {
    setCard(c);
    setVariant(undefined);
    setPaid('');
    s.setText('');
  };
  const record = (kind: 'buy' | 'sell') => {
    if (!card || amount == null || amount < 0) return;
    setLedger((l) => [{ id: uid(), kind, name: card.name, amount, at: new Date().toISOString() }, ...l]);
    if (kind === 'buy' && addToCollection) {
      addOwned({ card, qty: 1, cost: amount, graded: false, condition: cond, variant, boughtOn: todayKey() });
    }
    setPaid('');
  };

  const big = { color: colors.text, fontFamily: mono, fontWeight: '800' as const };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: Math.max(insets.top, 10) }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40, maxWidth: 720, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>Card show mode</Text>
            <Btn label="Done" onPress={onClose} />
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[
              ['BOUGHT', totals.bought, colors.text],
              ['SOLD', totals.sold, colors.text],
              ['NET', totals.net, totals.net >= 0 ? colors.green : colors.red],
            ].map(([k, v, c]) => (
              <Panel key={k as string} style={{ flex: 1, padding: 12 }}>
                <Text style={{ color: colors.muted, fontSize: 11, letterSpacing: 2, fontWeight: '700' }}>{k as string}</Text>
                <Text style={{ color: c as string, fontFamily: mono, fontWeight: '800', fontSize: 20 }} numberOfLines={1} adjustsFontSizeToFit>
                  {formatMoney(v as number)}
                </Text>
              </Panel>
            ))}
          </View>

          <SearchBox value={s.text} onChangeText={s.setText} placeholder="Search a card…" large />
          {s.error ? <Text style={{ color: colors.red }}>{s.error}</Text> : null}
          {s.results.length > 0 ? (
            <Panel>
              {s.results.slice(0, 5).map((c) => (
                <Pressable key={c.id} onPress={() => pick(c)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                  <Image source={{ uri: c.images.small }} style={{ width: 40, height: 56, borderRadius: 4 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{c.name}</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>{c.set.name} · #{c.number}</Text>
                  </View>
                  <Text style={{ color: colors.text, fontFamily: mono }}>{marketPrice(c) != null ? formatMoney(marketPrice(c)) : 'No price'}</Text>
                </Pressable>
              ))}
            </Panel>
          ) : null}

          {card ? (
            <Panel style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Image source={{ uri: card.images.small }} style={{ width: 64, height: 89, borderRadius: 6 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{card.name}</Text>
                  <Text style={{ color: colors.muted }}>{card.set.name} · #{card.number}</Text>
                  <Text style={{ color: colors.muted, marginTop: 4 }}>Market (Near Mint)</Text>
                  <Text style={{ ...big, fontSize: 22 }}>{market != null ? formatMoney(market) : 'No price yet'}</Text>
                </View>
              </View>
              {variants.length > 1 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {variants.map((v) => (
                    <Chip key={v.key} label={`${v.label} ${formatMoney(v.market)}`} active={(variant ?? variants[0].key) === v.key} onPress={() => setVariant(v.key)} />
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CONDS.map((c) => (
                  <Chip key={c} label={c === 'Near Mint' ? 'NM' : c === 'Lightly Played' ? 'LP' : c === 'Moderately Played' ? 'MP' : 'HP'} active={cond === c} onPress={() => setCond(c)} />
                ))}
                <Text style={{ color: colors.muted, alignSelf: 'center', fontSize: 12 }}>{cond !== 'Near Mint' ? `${Math.round(factor * 100)}% of NM (a rule of thumb)` : ''}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {OFFER_PCTS.map((p) => (
                  <Chip key={p} label={`${p}%`} active={custom.trim() === '' && pct === p} onPress={() => { setPct(p); setCustom(''); }} />
                ))}
                <TextInput
                  value={custom}
                  onChangeText={setCustom}
                  keyboardType="decimal-pad"
                  placeholder="other %"
                  placeholderTextColor={colors.muted}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, color: colors.text, width: 90 }}
                />
              </View>
              <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                <Text style={{ color: colors.muted, letterSpacing: 2, fontWeight: '700', fontSize: 12 }}>{usePct}% OFFER</Text>
                <Text style={{ ...big, fontSize: 52 }} adjustsFontSizeToFit numberOfLines={1}>{offer != null ? formatMoney(offer) : '—'}</Text>
                {offer == null ? <Text style={{ color: colors.muted }}>No market price for this card, so there is no offer to work out.</Text> : null}
              </View>
              <TextInput
                value={paid}
                onChangeText={setPaid}
                keyboardType="decimal-pad"
                placeholder={offer != null ? `Deal price ($), blank = ${formatMoney(offer)}` : 'Deal price ($)'}
                placeholderTextColor={colors.muted}
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 16 }}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.text, flex: 1 }}>Add to my collection when I buy</Text>
                <Switch value={addToCollection} onValueChange={setAddToCollection} trackColor={{ true: colors.gold, false: colors.border }} />
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn kind="gold" label="I bought it" icon="arrow-down-circle-outline" disabled={amount == null} onPress={() => record('buy')} />
                <Btn label="I sold it" icon="arrow-up-circle-outline" disabled={amount == null} onPress={() => record('sell')} />
              </View>
            </Panel>
          ) : null}

          <Panel style={{ gap: 8 }}>
            <Text style={{ color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>TODAY</Text>
            {ledger.length === 0 ? (
              <Text style={{ color: colors.muted, lineHeight: 21 }}>Nothing yet. Each buy and sale you record shows here and in the totals above. The list clears itself tomorrow.</Text>
            ) : (
              <>
                {ledger.slice(0, 30).map((x) => (
                  <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ color: x.kind === 'buy' ? colors.red : colors.green, fontWeight: '800', width: 40 }}>{x.kind === 'buy' ? 'BUY' : 'SELL'}</Text>
                    <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{x.name}</Text>
                    <Text style={{ color: colors.text, fontFamily: mono }}>{formatMoney(x.amount)}</Text>
                    <Pressable onPress={() => setLedger((l) => l.filter((y) => y.id !== x.id))}>
                      <Text style={{ color: colors.muted, paddingHorizontal: 6 }}>✕</Text>
                    </Pressable>
                  </View>
                ))}
                <Btn label="Clear today" onPress={() => setLedger([])} />
              </>
            )}
          </Panel>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            Offers use TCGplayer Near Mint market prices and are a starting point for a conversation, not what a card will sell for. Condition percentages are rules of thumb.
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}
