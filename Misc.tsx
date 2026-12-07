import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import { Btn, Chip, Empty, Loading, PageHead, Panel, Screen, SearchBox } from '../ui';
import { featuredCards, rankedCards } from '../api';
import { Card } from '../types';
import { CardRow } from './CardDetail';
import { useCardSearch } from './Home';

const browseCache: Record<string, Card[]> = {};

/** Menu → Catalog → Card database. Also the target of "Add cards". Opens with cards already listed. */
export function CardDatabase() {
  const nav = useNavigation<any>();
  const s = useCardSearch();
  const [mode, setMode] = useState<'Popular' | 'Most valuable'>('Popular');
  const [shown, setShown] = useState<Card[]>(browseCache.Popular ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (browseCache[mode]) {
      setShown(browseCache[mode]);
      return;
    }
    let live = true;
    setBusy(true);
    setErr('');
    const load = mode === 'Popular' ? featuredCards() : rankedCards(undefined, undefined, 40).then((r) => r.map((x) => x.card));
    load
      .then((cards) => {
        if (!live) return;
        browseCache[mode] = cards;
        setShown(cards);
      })
      .catch((e: any) => live && setErr(e?.message ?? 'Could not load cards.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [mode]);

  const searching = s.text.trim().length > 0;
  return (
    <Screen>
      <PageHead eyebrow="Catalog" title="Card database" text="Search every card synced from pokemontcg.io, or start with the cards below." />
      <SearchBox value={s.text} onChangeText={s.setText} placeholder="Search a card, set, or number" />
      {s.error ? <Text style={{ color: colors.red }}>{s.error}</Text> : null}
      {!searching ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip label="Popular" active={mode === 'Popular'} onPress={() => setMode('Popular')} />
          <Chip label="Most valuable" active={mode === 'Most valuable'} onPress={() => setMode('Most valuable')} />
          <Btn icon="layers-outline" label="Browse by set" onPress={() => nav.navigate('Sets')} />
        </View>
      ) : null}
      {!searching && busy ? <Loading /> : null}
      {!searching && err ? <Text style={{ color: colors.red }}>{err}</Text> : null}
      <Panel>
        {(searching ? s.results : shown).length === 0 ? (
          <Empty icon="search-outline" text={searching ? 'No cards found yet.' : busy ? 'Loading cards…' : 'Type to search the catalog.'} />
        ) : (
          (searching ? s.results : shown).map((c) => (
            <CardRow key={c.id} card={c} onPress={() => nav.navigate('CardDetail', { card: c })} />
          ))
        )}
      </Panel>
    </Screen>
  );
}

/**
 * Pages in the menu that exist in the Base44 app but whose content was not
 * visible in the screenshots. Each is a stub to fill in.
 */
export function Placeholder({ route }: any) {
  const { title, eyebrow } = route.params as { title: string; eyebrow: string };
  return (
    <Screen>
      <PageHead eyebrow={eyebrow} title={title} />
      <Panel>
        <Empty icon="construct-outline" title="Not built yet" text={`${title} is listed in the menu but has no screen yet.`} />
      </Panel>
    </Screen>
  );
}
