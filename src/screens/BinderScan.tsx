import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, GradientTitle, Loading, Panel, Screen, usePhoto } from '../ui';
import { formatMoney, matchCards } from '../api';
import { identifyBinder, BinderSlot } from '../server';
import { track } from '../analytics';
import { Card } from '../types';
import { BoxItem, addItem, itemId, rate } from '../shoebox';
import { useBox } from '../shoeboxStore';

type Row = { slot: BinderSlot; card: Card | null; on: boolean };

/** One photo of a binder page: find each card, flag the valuable ones, add them to the box together. */
export default function BinderScan() {
  const nav = useNavigation<any>();
  const photo = usePhoto();
  const [, updateBox] = useBox();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [added, setAdded] = useState(0);

  useEffect(() => {
    track('binder_scan_open', 'BinderScan');
  }, []);

  const run = async () => {
    if (!photo.photo) return;
    setBusy(true);
    setError('');
    setNote('');
    setRows(null);
    setAdded(0);
    try {
      const g = await identifyBinder(photo.photo);
      if (!g.cards.length) {
        setNote(g.notes || 'No cards could be read. Try a straight-on photo with the whole page in view and good light.');
        setRows([]);
        return;
      }
      const matched = await Promise.all(
        g.cards.map(async (slot): Promise<Row> => {
          try {
            const m = await matchCards(slot.name, slot.number ?? undefined, slot.setName ?? undefined);
            return { slot, card: m[0] ?? null, on: !!m[0] && (slot.confidence ?? 0) >= 0.5 };
          } catch {
            return { slot, card: null, on: false };
          }
        }),
      );
      setRows(matched);
    } catch (e: any) {
      setError(e?.message ?? 'Scan failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (photo.photo) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.photo]);

  const rated = useMemo(
    () => (rows ?? []).map((r) => (r.card ? rate({ id: itemId(r.card, 'Near Mint'), card: r.card, qty: 1, condition: 'Near Mint' } as BoxItem) : null)),
    [rows],
  );
  const worthLook = (i: number) => {
    const v = rated[i]?.verdict;
    return v === 'grade' || v === 'sell';
  };
  const selected = (rows ?? []).map((r, i) => ({ r, i })).filter(({ r }) => r.on && r.card);
  const selValue = selected.reduce((n, { i }) => n + (rated[i]?.unit ?? 0), 0);
  const valuable = selected.filter(({ i }) => worthLook(i));

  const toggle = (i: number) => setRows((p) => (p ? p.map((r, k) => (k === i && r.card ? { ...r, on: !r.on } : r)) : p));
  const addThese = (list: { r: Row; i: number }[]) => {
    updateBox((prev) => list.reduce((acc, { r }) => addItem(acc, r.card as Card, 'Near Mint'), prev));
    setAdded((n) => n + list.length);
    setRows((p) => (p ? p.map((r) => (list.some((x) => x.r === r) ? { ...r, on: false } : r)) : p));
    track('binder_scan_add', 'BinderScan');
  };

  return (
    <Screen>
      <GradientTitle size={32}>Scan a binder page</GradientTitle>
      <Text style={{ color: colors.muted }}>
        Lay the page flat in good light and take one photo with all the pockets in view. We find each card, point out the ones worth a look, and add them to your box together.
      </Text>
      <Pressable onPress={photo.choose} style={{ height: 300, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {photo.uri ? <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : <Text style={{ color: colors.muted, textAlign: 'center', paddingHorizontal: 30 }}>No photo yet</Text>}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Btn kind="gold" label="Take photo" icon="camera-outline" onPress={photo.shoot} /></View>
        <View style={{ flex: 1 }}><Btn label="Choose photo" icon="images-outline" onPress={photo.choose} /></View>
      </View>
      {photo.error ? <Text style={{ color: colors.red }}>{photo.error}</Text> : null}
      {busy ? <Loading /> : null}
      {busy ? <Text style={{ color: colors.muted, textAlign: 'center' }}>Reading the page… this takes a few seconds.</Text> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}
      {note ? <Text style={{ color: colors.text }}>{note}</Text> : null}

      {rows && rows.length ? (
        <Panel style={{ gap: 12 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>
            Found {rows.length} card{rows.length === 1 ? '' : 's'}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            Check each match against your page, because photos of sleeves can fool the reader. Tap a row to include or skip it. Priced as Near Mint.
          </Text>
          {rows.map((r, i) => {
            const unit = rated[i]?.unit;
            return (
              <Pressable key={`${r.slot.slot}-${r.slot.name}`} onPress={() => toggle(i)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', opacity: r.card ? 1 : 0.6 }}>
                <Text style={{ color: r.on ? colors.green : colors.muted, fontSize: 22, width: 24 }}>{r.on ? '✓' : '○'}</Text>
                {r.card ? <Image source={{ uri: r.card.images.small }} style={{ width: 40, height: 56, borderRadius: 4 }} /> : <View style={{ width: 40, height: 56, borderRadius: 4, backgroundColor: colors.tintSlot }} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{r.card ? r.card.name : r.slot.name}</Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }} numberOfLines={1}>
                    {r.card ? `${r.card.set.name} · #${r.card.number}` : 'No catalog match. Try the Scan tab for this one.'}
                  </Text>
                  {r.card && (r.slot.confidence ?? 0) < 0.6 ? <Text style={{ color: colors.amber, fontSize: 12 }}>Not sure about this match</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{r.card ? (unit == null ? 'No price' : formatMoney(unit)) : ''}</Text>
                  {r.card && unit != null ? <Text style={{ color: worthLook(i) ? colors.gold : colors.muted, fontSize: 12, fontWeight: '700' }}>{worthLook(i) ? 'Worth a look' : 'Bulk'}</Text> : null}
                </View>
              </Pressable>
            );
          })}
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {selected.length} selected · about {formatMoney(selValue)}
          </Text>
          <View style={{ gap: 10 }}>
            <Btn kind="gold" icon="add" label={`Add ${selected.length} selected to My Box`} disabled={!selected.length} onPress={() => addThese(selected)} />
            {valuable.length && valuable.length < selected.length ? (
              <Btn label={`Add only the ${valuable.length} worth a look`} onPress={() => addThese(valuable)} />
            ) : null}
          </View>
        </Panel>
      ) : null}

      {added ? (
        <Panel style={{ gap: 8 }}>
          <Text style={{ color: colors.green, fontWeight: '800' }}>{added} card{added === 1 ? '' : 's'} added to your box.</Text>
          <Btn icon="archive-outline" label="Open my box" onPress={() => nav.navigate('Shoebox')} />
        </Panel>
      ) : null}
      {photo.uri ? <Btn label="Scan another page" onPress={() => { photo.clear(); setRows(null); setNote(''); setError(''); }} /> : null}
    </Screen>
  );
}
