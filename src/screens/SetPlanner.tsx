import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, Empty, Loading, PageHead, Panel, Screen, Segmented } from '../ui';
import { useStore } from '../store';
import { cardTcgplayerUrl, fetchSetCards, formatMoney, SetInfo } from '../api';
import { planCompletion, PlanMode } from '../planner';
import { Card } from '../types';

const PAGE = 40;

/** Set page → "Plan completion": what is missing, cheapest first, and what a budget covers. */
export default function SetPlanner({ route }: any) {
  const nav = useNavigation<any>();
  const set: SetInfo = route.params.set;
  const { owned, wishlist, addWishlist } = useStore();
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<PlanMode>('main');
  const [budgetText, setBudgetText] = useState('');
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    fetchSetCards(set.id)
      .then(setCards)
      .catch((e) => setError(e?.message ?? 'Could not load this set.'))
      .finally(() => setBusy(false));
  }, [set.id]);

  const ownedIds = useMemo(() => new Set(owned.filter((e) => e.qty > 0).map((e) => e.card.id)), [owned]);
  const wished = useMemo(() => new Set(wishlist.map((w) => w.card.id)), [wishlist]);
  const budgetNum = parseFloat(budgetText.replace(/[^0-9.]/g, ''));
  const budget = budgetNum > 0 ? budgetNum : null;
  const plan = useMemo(() => planCompletion(cards, ownedIds, budget, mode, set.printedTotal), [cards, ownedIds, budget, mode, set.printedTotal]);

  return (
    <Screen>
      <PageHead eyebrow="Set planner" title={set.name} text="See what you still need, cheapest cards first, and how far a budget gets you. Prices are stored market prices, so check the live price before you buy." />
      <Segmented options={['Main set', 'Master set']} value={mode === 'main' ? 'Main set' : 'Master set'} onChange={(v) => { setMode(v === 'Main set' ? 'main' : 'master'); setLimit(PAGE); }} />
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
        Main set = the numbered cards (1 to {set.printedTotal ?? 'the printed total'}). Master set also counts secret rares and everything above that number.
      </Text>
      <TextInput
        value={budgetText}
        onChangeText={setBudgetText}
        placeholder="Your budget in dollars (optional)"
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 16 }}
      />
      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red }}>{error}</Text> : null}
      {!busy && !error ? (
        <Panel style={{ gap: 6 }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>
            You have {plan.ownedCount} of {plan.considered}
          </Text>
          <Text style={{ color: colors.text, lineHeight: 22 }}>
            {plan.missingCount === 0 ? 'This set is complete.' : `Missing ${plan.missingCount}. Buying every priced one at market price costs about ${formatMoney(plan.costToFinish)}.`}
          </Text>
          {budget != null && plan.missingCount > 0 ? (
            <Text style={{ color: colors.green, lineHeight: 22 }}>
              {formatMoney(budget)} covers the {plan.addable} cheapest missing card{plan.addable === 1 ? '' : 's'} ({formatMoney(plan.spend)}). About {formatMoney(plan.leftToFinish)} more finishes the rest.
            </Text>
          ) : null}
          {plan.unpriced.length ? (
            <Text style={{ color: colors.muted, fontSize: 13 }}>{plan.unpriced.length} missing card{plan.unpriced.length === 1 ? ' has' : 's have'} no price yet and {plan.unpriced.length === 1 ? 'is' : 'are'} not counted in the cost.</Text>
          ) : null}
        </Panel>
      ) : null}
      {!busy && plan.rows.length === 0 && plan.missingCount > 0 ? <Empty icon="pricetag-outline" text="No prices are available for the missing cards yet." /> : null}
      {plan.rows.slice(0, limit).map((r) => (
        <Panel key={r.card.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Pressable onPress={() => nav.navigate('CardDetail', { card: r.card })}>
              <Image source={{ uri: r.card.images.small }} style={{ width: 56, height: 78, borderRadius: 6 }} />
            </Pressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{r.card.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>#{r.card.number}{r.card.rarity ? ` · ${r.card.rarity}` : ''}</Text>
              <Text style={{ color: colors.text, fontWeight: '800' }}>
                {formatMoney(r.price)}
                <Text style={{ color: r.within ? colors.green : colors.muted, fontWeight: '600', fontSize: 12 }}>
                  {'  '}running total {formatMoney(r.cumulative)}{r.within ? ' · within budget' : ''}
                </Text>
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn icon="open-outline" label="TCGplayer" onPress={() => Linking.openURL(cardTcgplayerUrl(r.card)).catch(() => {})} />
            <Btn icon="heart-outline" label={wished.has(r.card.id) ? 'On wishlist' : 'Add to wishlist'} disabled={wished.has(r.card.id)} onPress={() => addWishlist(r.card, r.price)} />
          </View>
        </Panel>
      ))}
      {plan.rows.length > limit ? <Btn label={`Show ${Math.min(PAGE, plan.rows.length - limit)} more`} onPress={() => setLimit(limit + PAGE)} /> : null}
    </Screen>
  );
}
