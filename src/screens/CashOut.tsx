import React, { useEffect, useMemo } from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import { Btn, PageHead, Panel, Screen } from '../ui';
import { formatMoney } from '../api';
import { track } from '../analytics';
import { useBox } from '../shoeboxStore';
import { rateAll } from '../shoebox';
import { boxPlaces } from '../placesToSell';
import { PlacesToSell } from '../PlacesToSell';

/** Third tab: where to turn the whole box into cash, and what you would keep at each place. */
export default function CashOut() {
  const nav = useNavigation<any>();
  const [items] = useBox();
  useEffect(() => {
    track('cashout_open', 'CashOut');
  }, []);
  const rated = useMemo(() => rateAll(items), [items]);
  const box = useMemo(() => boxPlaces(rated.map((r) => ({ unit: r.unit ?? 0, qty: r.item.qty }))), [rated]);
  const cards = rated.reduce((n, r) => n + r.item.qty, 0);

  return (
    <Screen>
      <PageHead eyebrow="Cash out" title="Turn your cards into cash" text="See what you would keep at each place, after fees and shipping, then follow the steps." />
      {box ? (
        <>
          <Panel style={{ gap: 4 }}>
            <Text style={{ color: colors.muted }}>Your box ({cards} card{cards === 1 ? '' : 's'}) is worth about</Text>
            <Text style={{ color: colors.text, fontSize: 38, fontWeight: '800' }}>{formatMoney(box.market)}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Estimates from TCGplayer Near Mint prices, lowered for condition.</Text>
          </Panel>
          <PlacesToSell
            price={box.market}
            places={box.places}
            condition="the condition you chose"
            cardName="Pokemon cards"
            footer={`Estimates for your whole box (${formatMoney(box.market)}), selling each card on its own.`}
          />
          <Panel style={{ gap: 10 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Got an offer from a shop or a buyer?</Text>
            <Text style={{ color: colors.muted }}>Pick the cards they want, type their price, and see if it is fair.</Text>
            <Btn kind="gold" icon="pricetag-outline" label="Check an offer" onPress={() => nav.navigate('Box')} />
          </Panel>
        </>
      ) : (
        <Panel style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Your box is empty</Text>
          <Text style={{ color: colors.muted }}>Scan or add cards first. Then this tab shows what you would keep at TCGplayer, eBay and local shops.</Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn kind="gold" icon="scan-outline" label="Scan a card" onPress={() => nav.navigate('Scan')} />
            <Btn icon="archive-outline" label="Open My Box" onPress={() => nav.navigate('Box')} />
          </View>
        </Panel>
      )}
    </Screen>
  );
}
