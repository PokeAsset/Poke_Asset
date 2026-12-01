import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { colors } from './theme';
import { Panel } from './ui';
import { useStore } from './store';
import { marketPrice } from './api';
import { advise, SeriesPoint } from './advisor';
import { Card } from './types';

const TONE = { sell: '#e0a030', hold: '#6aa0ff', grade: '#3ecf8e', none: '#8a8f9a' } as const;
const GRADING_COST = 30; // rough all-in cost per card (fee + shipping + insurance); PokéGrade lets you edit your own
const SELL_FEE = 13;

/** Card page: a plain-rules suggestion with every reason shown. */
export function AdvisorPanel({ card }: { card: Card }) {
  const { owned, extras, history } = useStore();
  const advice = useMemo(() => {
    const mine = owned.filter((e) => e.card.id === card.id && e.qty > 0);
    const copies = mine.reduce((n, e) => n + e.qty, 0);
    const paid = mine.filter((e) => e.cost > 0);
    const paidQty = paid.reduce((n, e) => n + e.qty, 0);
    const avgCost = paidQty > 0 ? paid.reduce((n, e) => n + e.cost * e.qty, 0) / paidQty : null;
    const info = extras[card.id];
    let series: SeriesPoint[] = info?.rawHistory ?? [];
    if (series.length < 2) series = (history[card.id] ?? []).filter((h) => h.raw != null).map((h) => ({ date: h.date, price: h.raw as number }));
    return advise({
      market: marketPrice(card),
      copies,
      avgCost,
      rawSeries: series,
      psa10: info?.values?.['PSA 10']?.price ?? null,
      psa9: info?.values?.['PSA 9']?.price ?? null,
      gradingCost: GRADING_COST,
      sellFeePct: SELL_FEE,
    });
  }, [card, owned, extras, history]);

  return (
    <Panel style={{ gap: 10 }}>
      <Text style={{ color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>SELL, HOLD OR GRADE?</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: TONE[advice.verdict] }} />
        <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', flex: 1 }}>{advice.headline}</Text>
      </View>
      {advice.reasons.map((r, i) => (
        <Text key={i} style={{ color: colors.text, lineHeight: 22 }}>
          • {r}
        </Text>
      ))}
      {advice.facts.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4 }}>
          {advice.facts.map((f) => (
            <Text key={f.label} style={{ color: colors.muted, fontSize: 13 }}>
              {f.label}: <Text style={{ color: colors.text, fontWeight: '700' }}>{f.value}</Text>
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        Simple rules over the prices and history this app has. Not financial advice, and prices can change quickly. Graded prices appear after you fetch them on the card page.
      </Text>
    </Panel>
  );
}
