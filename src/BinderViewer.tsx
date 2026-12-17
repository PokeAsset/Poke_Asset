import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Modal, PanResponder, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from './theme';
import { Btn, Chip, Panel, SearchBox } from './ui';
import { useStore } from './store';
import { formatMoney } from './api';
import { entryValue } from './portfolio';
import { Binder, Card, OwnedEntry } from './types';
import { BINDER_COLORS, LAYOUTS, binderSlots, filledCount, pageCount, pageToSpread, slotKey, slotsPerPage, spreadCount, spreadPages } from './binder';

const INK = '#f3ead8';
const PAGE_BG = '#171a21';

type Geo = { pw: number; ph: number; pocketW: number; pocketH: number; pad: number; gap: number };

/** Page size: two pages side by side, shrunk until the spread fits the screen. */
function geometry(b: Binder, width: number, height: number): Geo {
  const pad = 10;
  const gap = 6;
  const label = 20;
  const sizeFor = (pw: number): Geo => {
    const pocketW = Math.max(20, (pw - pad * 2 - gap * (b.cols - 1)) / b.cols);
    const pocketH = (pocketW * 88) / 63;
    return { pw, ph: pad * 2 + label + b.rows * pocketH + gap * (b.rows - 1), pocketW, pocketH, pad, gap };
  };
  const maxH = Math.max(220, height - 250);
  let g = sizeFor(Math.floor(Math.min(width - 56, 860) / 2));
  for (let i = 0; i < 3 && g.ph > maxH; i++) g = sizeFor(Math.floor((g.pw * maxH) / g.ph));
  return { ...g, pw: Math.floor(g.pw), ph: Math.ceil(g.ph) };
}

function Rings({ side, g }: { side: 'left' | 'right'; g: Geo }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, [side]: -5, justifyContent: 'space-evenly' } as any}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#b9bfc9', borderWidth: 1, borderColor: '#6d7480' }} />
      ))}
    </View>
  );
}

/** One side of a sheet: a grid of clear pockets. page === null is the inside of a cover. */
function PageView({
  page, binder, slots, g, side, onPocket,
}: {
  page: number | null;
  binder: Binder;
  slots: Map<string, OwnedEntry>;
  g: Geo;
  side: 'left' | 'right';
  onPocket: (page: number, slot: number, e?: OwnedEntry) => void;
}) {
  if (page === null) {
    return (
      <View style={{ width: g.pw, height: g.ph, backgroundColor: binder.color, opacity: 0.92, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, letterSpacing: 2 }}>{side === 'left' ? 'INSIDE COVER' : 'BACK COVER'}</Text>
      </View>
    );
  }
  const per = slotsPerPage(binder);
  const rows: React.ReactNode[] = [];
  for (let r = 0; r < binder.rows; r++) {
    const cells: React.ReactNode[] = [];
    for (let c = 0; c < binder.cols; c++) {
      const i = r * binder.cols + c;
      if (i >= per) continue;
      const e = slots.get(slotKey(page, i));
      cells.push(
        <Pressable
          key={i}
          onPress={() => onPocket(page, i, e)}
          style={{
            width: g.pocketW, height: g.pocketH, marginRight: c < binder.cols - 1 ? g.gap : 0, borderRadius: 4,
            borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.04)', overflow: 'hidden',
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          {e ? (
            <>
              <Image source={{ uri: e.card.images.small }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '38%', backgroundColor: 'rgba(255,255,255,0.08)' }} />
              {e.qty > 1 ? (
                <View style={{ position: 'absolute', right: 2, bottom: 2, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 }}>
                  <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>×{e.qty}</Text>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={{ color: 'rgba(255,255,255,0.22)', fontSize: 18 }}>+</Text>
          )}
        </Pressable>,
      );
    }
    rows.push(
      <View key={r} style={{ flexDirection: 'row', marginBottom: r < binder.rows - 1 ? g.gap : 0 }}>
        {cells}
      </View>,
    );
  }
  return (
    <View style={{ width: g.pw, height: g.ph, backgroundColor: PAGE_BG, padding: g.pad, borderRadius: 6 }}>
      {rows}
      <Text style={{ position: 'absolute', bottom: 4, left: 0, right: 0, textAlign: 'center', color: 'rgba(243,234,216,0.4)', fontSize: 11 }}>{page + 1}</Text>
      <Rings side={side === 'left' ? 'right' : 'left'} g={g} />
    </View>
  );
}

/**
 * A page that turns. It is drawn flat: the front face until it is edge-on, then the back face mirrored.
 * 'next' turns the right page over to the left; 'prev' turns the left page over to the right.
 */
function Leaf({ g, dir, progress, front, back }: { g: Geo; dir: 'next' | 'prev'; progress: Animated.Value; front: React.ReactNode; back: React.ReactNode }) {
  const [showBack, setShowBack] = useState(false);
  useEffect(() => {
    const id = progress.addListener(({ value }) => setShowBack(value >= 0.5));
    return () => progress.removeListener(id);
  }, [progress]);
  const deg = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', dir === 'next' ? '-180deg' : '180deg'] });
  const shade = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.5, 0] });
  const half = g.pw / 2;
  const transform =
    dir === 'next'
      ? [{ perspective: 2200 }, { translateX: -half }, { rotateY: deg }, { translateX: half }]
      : [{ perspective: 2200 }, { translateX: half }, { rotateY: deg }, { translateX: -half }];
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: dir === 'next' ? g.pw : 0, width: g.pw, height: g.ph, transform: transform as any }}>
      {showBack ? <View style={{ flex: 1, transform: [{ scaleX: -1 }] }}>{back}</View> : front}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', opacity: shade, borderRadius: 6 }} />
    </Animated.View>
  );
}

function CoverFace({ binder, g }: { binder: Binder; g: Geo }) {
  return (
    <View style={{ width: g.pw, height: g.ph, backgroundColor: binder.color, borderRadius: 8, borderWidth: 3, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 14, backgroundColor: 'rgba(0,0,0,0.28)' }} />
      <View style={{ borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 4, maxWidth: '88%' }}>
        <Text style={{ color: '#fff', fontSize: Math.max(16, Math.min(26, g.pw / 11)), fontWeight: '800', textAlign: 'center' }} numberOfLines={3}>{binder.name}</Text>
      </View>
      <Text style={{ color: 'rgba(255,255,255,0.55)', marginTop: 14, fontSize: 12, letterSpacing: 3 }}>COLLECTION</Text>
    </View>
  );
}

export function BinderViewer({ binderId, onClose, onOpenCard }: { binderId: string; onClose: () => void; onOpenCard: (c: Card) => void }) {
  const { binders, owned, placeCard, arrangeBinder, updateBinder, removeBinder } = useStore();
  const binder = binders.find((b) => b.id === binderId);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [phase, setPhase] = useState<'closed' | 'open'>('closed');
  const [spread, setSpread] = useState(0);
  const [flip, setFlip] = useState<null | 'next' | 'prev'>(null);
  const [zoomEntry, setZoomEntry] = useState<OwnedEntry | null>(null);
  const [pick, setPick] = useState<{ page: number; slot: number } | null>(null);
  const [pickQ, setPickQ] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [jump, setJump] = useState('');

  const zoom = useRef(new Animated.Value(0)).current;
  const openA = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const intro = useRef<Animated.CompositeAnimation | null>(null);

  const g = useMemo(() => (binder ? geometry(binder, width, height) : null), [binder?.rows, binder?.cols, width, height]);
  const slots = useMemo(() => binderSlots(owned, binderId), [owned, binderId]);

  // First-person intro: the binder lies on the table, you lean in, and the cover swings open.
  useEffect(() => {
    intro.current = Animated.sequence([
      Animated.timing(zoom, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.delay(120),
      Animated.timing(openA, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
    ]);
    intro.current.start(({ finished }) => {
      if (finished) setPhase('open');
    });
    return () => intro.current?.stop();
  }, []);

  const skipIntro = () => {
    intro.current?.stop();
    zoom.setValue(1);
    openA.setValue(1);
    setPhase('open');
  };

  const total = binder ? spreadCount(binder) : 1;
  const go = useCallback(
    (dir: 'next' | 'prev') => {
      if (!binder || phase !== 'open' || flip) return;
      const target = dir === 'next' ? spread + 1 : spread - 1;
      if (target < 0 || target >= spreadCount(binder)) return;
      setFlip(dir);
      progress.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start(() => {
        setSpread(target);
        setFlip(null);
        progress.setValue(0);
      });
    },
    [binder, phase, flip, spread, progress],
  );
  const goRef = useRef(go);
  goRef.current = go;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const h = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (ev.key === 'ArrowRight') goRef.current('next');
      else if (ev.key === 'ArrowLeft') goRef.current('prev');
      else if (ev.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, s) => Math.abs(s.dx) > 18 && Math.abs(s.dx) > Math.abs(s.dy) * 1.5,
      onPanResponderRelease: (_, s) => {
        if (s.dx < -40) goRef.current('next');
        else if (s.dx > 40) goRef.current('prev');
      },
    }),
  ).current;

  if (!binder || !g) return null;

  const onPocket = (page: number, slot: number, e?: OwnedEntry) => {
    if (phase !== 'open' || flip) return;
    if (e) setZoomEntry(e);
    else {
      setPickQ('');
      setPick({ page, slot });
    }
  };

  const page = (p: number | null, side: 'left' | 'right') => <PageView page={p} binder={binder} slots={slots} g={g} side={side} onPocket={onPocket} />;
  const cur = spreadPages(binder, spread);
  let left: React.ReactNode;
  let right: React.ReactNode;
  let leaf: React.ReactNode = null;
  if (phase === 'closed') {
    left = page(null, 'left');
    right = page(0, 'right');
    leaf = <Leaf g={g} dir="next" progress={openA} front={<CoverFace binder={binder} g={g} />} back={page(null, 'left')} />;
  } else if (flip === 'next') {
    const nx = spreadPages(binder, spread + 1);
    left = page(cur.left, 'left');
    right = page(nx.right, 'right');
    leaf = <Leaf g={g} dir="next" progress={progress} front={page(cur.right, 'right')} back={page(nx.left, 'left')} />;
  } else if (flip === 'prev') {
    const pv = spreadPages(binder, spread - 1);
    left = page(pv.left, 'left');
    right = page(cur.right, 'right');
    leaf = <Leaf g={g} dir="prev" progress={progress} front={page(cur.left, 'left')} back={page(pv.right, 'right')} />;
  } else {
    left = page(cur.left, 'left');
    right = page(cur.right, 'right');
  }

  const camScale = zoom.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });
  const camTilt = zoom.interpolate({ inputRange: [0, 1], outputRange: ['58deg', '5deg'] });
  const shift = openA.interpolate({ inputRange: [0, 1], outputRange: [-g.pw / 2, 0] });
  const leftFade = openA.interpolate({ inputRange: [0, 0.35, 0.6], outputRange: [0, 0, 1], extrapolate: 'clamp' });

  const filled = filledCount(owned, binderId);
  const capacity = pageCount(binder) * slotsPerPage(binder);
  const label =
    cur.left === null ? 'Front cover · page 1' : cur.right === null ? `Page ${cur.left + 1} · back cover` : `Pages ${cur.left + 1}–${cur.right + 1}`;
  const waiting = owned.filter((e) => !e.place && (!pickQ.trim() || e.card.name.toLowerCase().includes(pickQ.trim().toLowerCase())));

  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0b0805', paddingTop: Math.max(insets.top, 10) }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(150,90,30,0.10)' }} />
        <View style={{ paddingHorizontal: 14, paddingBottom: 8, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: INK, fontSize: 20, fontWeight: '800' }} numberOfLines={1}>{binder.name}</Text>
              <Text style={{ color: 'rgba(243,234,216,0.6)', fontSize: 13 }}>
                {filled} of {capacity} pockets filled · tap an empty pocket to add a card
              </Text>
            </View>
            <Pressable onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={24} color={INK} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Btn
              icon="sparkles-outline"
              label="Auto-arrange"
              onPress={() => {
                const r = arrangeBinder(binderId);
                setMsg(r.placed === 0 && r.left === 0 ? 'Every card is already in a binder.' : `Placed ${r.placed} card${r.placed === 1 ? '' : 's'} in set and number order.${r.left > 0 ? ` ${r.left} did not fit, so add a sheet.` : ''}`);
              }}
            />
            <Btn icon="add" label="Add sheet" onPress={() => { if (binder.sheets < 60) updateBinder(binderId, { sheets: binder.sheets + 1 }); }} />
            <Btn
              icon="trash-outline"
              label={confirmDel ? 'Tap again to delete' : 'Delete binder'}
              onPress={() => {
                if (!confirmDel) return setConfirmDel(true);
                removeBinder(binderId);
                onClose();
              }}
            />
            <TextInput
              value={jump}
              onChangeText={setJump}
              onSubmitEditing={() => {
                const n = parseInt(jump, 10);
                if (!isNaN(n) && n >= 1 && n <= pageCount(binder) && phase === 'open' && !flip) setSpread(pageToSpread(n - 1));
                setJump('');
              }}
              keyboardType="number-pad"
              placeholder="Go to page"
              placeholderTextColor="rgba(243,234,216,0.4)"
              style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, color: INK, width: 110 }}
            />
          </View>
          {msg ? <Text style={{ color: '#f5b83d', lineHeight: 19 }}>{msg}</Text> : null}
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} {...pan.panHandlers}>
          <Animated.View style={{ transform: [{ perspective: 1500 }, { rotateX: camTilt }, { scale: camScale }, { translateX: shift }] as any }}>
            <Pressable onPress={phase === 'closed' ? skipIntro : undefined} disabled={phase !== 'closed'}>
              <View style={{ width: g.pw * 2, height: g.ph }}>
                <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: g.pw, height: g.ph, opacity: phase === 'closed' ? leftFade : 1 }}>{left}</Animated.View>
                <View style={{ position: 'absolute', left: g.pw, top: 0, width: g.pw, height: g.ph }}>{right}</View>
                <View pointerEvents="none" style={{ position: 'absolute', left: g.pw - 3, top: 0, width: 6, height: g.ph, backgroundColor: 'rgba(0,0,0,0.55)' }} />
                {leaf}
              </View>
            </Pressable>
          </Animated.View>
          {(['prev', 'next'] as const).map((d) => {
            const disabled = phase !== 'open' || (d === 'prev' ? spread <= 0 : spread >= total - 1);
            return (
              <Pressable
                key={d}
                onPress={() => go(d)}
                style={{
                  position: 'absolute', [d === 'prev' ? 'left' : 'right']: 4, top: '45%', width: 46, height: 46, borderRadius: 23,
                  backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center',
                  opacity: disabled ? 0.25 : 1,
                } as any}
              >
                <Ionicons name={d === 'prev' ? 'chevron-back' : 'chevron-forward'} size={26} color={INK} />
              </Pressable>
            );
          })}
        </View>
        <Text style={{ color: 'rgba(243,234,216,0.7)', textAlign: 'center', paddingBottom: Math.max(insets.bottom, 12), paddingTop: 6 }}>
          {phase === 'closed' ? 'Tap the binder to open it' : `${label} of ${pageCount(binder)} · swipe, use the arrows or the arrow keys`}
        </Text>

        {zoomEntry ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.86)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <ScrollView contentContainerStyle={{ alignItems: 'center', gap: 10, paddingVertical: 20 }}>
              <Image
                source={{ uri: zoomEntry.card.images.large || zoomEntry.card.images.small }}
                style={{ width: Math.min(width - 56, 300), height: (Math.min(width - 56, 300) * 88) / 63, borderRadius: 10 }}
                resizeMode="contain"
              />
              <Text style={{ color: INK, fontSize: 20, fontWeight: '800' }}>{zoomEntry.card.name}</Text>
              <Text style={{ color: 'rgba(243,234,216,0.7)' }}>
                {zoomEntry.card.set.name} · #{zoomEntry.card.number}
                {zoomEntry.graded ? ` · ${zoomEntry.company ?? ''} ${zoomEntry.grade ?? ''}`.trimEnd() : zoomEntry.condition ? ` · ${zoomEntry.condition}` : ''}
              </Text>
              <Text style={{ color: '#f5b83d', fontSize: 18, fontWeight: '800' }}>
                {entryValue(zoomEntry).perCopy == null ? 'No price yet' : formatMoney(entryValue(zoomEntry).perCopy)}
              </Text>
              {zoomEntry.qty > 1 ? <Text style={{ color: 'rgba(243,234,216,0.6)' }}>You own {zoomEntry.qty} copies. One pocket shows one.</Text> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                <Btn kind="gold" label="Card details" onPress={() => { const c = zoomEntry.card; setZoomEntry(null); onClose(); onOpenCard(c); }} />
                <Btn label="Take out of binder" onPress={() => { placeCard(zoomEntry.key, null); setZoomEntry(null); }} />
                <Btn label="Close" onPress={() => setZoomEntry(null)} />
              </View>
            </ScrollView>
          </View>
        ) : null}

        {pick ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.86)', justifyContent: 'center', padding: 14 }}>
            <View style={{ backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, maxHeight: '88%', padding: 14, gap: 10 }}>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Put a card on page {pick.page + 1}</Text>
              <SearchBox value={pickQ} onChangeText={setPickQ} placeholder="Search your cards" />
              <ScrollView keyboardShouldPersistTaps="handled">
                {waiting.length === 0 ? (
                  <Text style={{ color: colors.muted, lineHeight: 21, padding: 10 }}>
                    {owned.length === 0 ? 'You have no cards yet. Add cards from the catalog first.' : 'Every card you own is already in a binder, or nothing matches that search.'}
                  </Text>
                ) : (
                  waiting.slice(0, 60).map((e) => (
                    <Pressable
                      key={e.key}
                      onPress={() => {
                        placeCard(e.key, { binderId, page: pick.page, slot: pick.slot });
                        setPick(null);
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}
                    >
                      <Image source={{ uri: e.card.images.small }} style={{ width: 36, height: 50, borderRadius: 4 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{e.card.name}</Text>
                        <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>{e.card.set.name} · #{e.card.number}</Text>
                      </View>
                      <Text style={{ color: colors.amber, fontWeight: '700' }}>Put here</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
              <Btn label="Cancel" onPress={() => setPick(null)} />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/** The binders section of My cards: your binders as tiles, and a small form to make a new one. */
export function BindersPanel({ onOpenCard }: { onOpenCard: (c: Card) => void }) {
  const { binders, owned, addBinder } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const [layout, setLayout] = useState(0);
  const [sheets, setSheets] = useState(10);
  const [color, setColor] = useState(BINDER_COLORS[0]);
  const [err, setErr] = useState('');

  return (
    <Panel style={{ gap: 12 }}>
      <Text style={{ color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>BINDERS</Text>
      <Text style={{ color: colors.muted, lineHeight: 21 }}>
        Lay your cards out like a real binder and flip through the pages. Open one to see it up close.
      </Text>
      {binders.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {binders.map((b) => (
            <Pressable
              key={b.id}
              onPress={() => setOpenId(b.id)}
              style={{ width: '48%', flexDirection: 'row', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.panel }}
            >
              <View style={{ width: 14, backgroundColor: b.color }} />
              <View style={{ padding: 10, flex: 1, gap: 2 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{b.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {filledCount(owned, b.id)} of {pageCount(b) * slotsPerPage(b)} pockets
                </Text>
                <Text style={{ color: colors.amber, fontSize: 12 }}>Open</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {making ? (
        <View style={{ gap: 10 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Binder name (e.g. Charizards)"
            placeholderTextColor={colors.muted}
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 16 }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LAYOUTS.map((l, i) => (
              <Chip key={l.label} label={l.label} active={layout === i} onPress={() => setLayout(i)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ color: colors.text }}>Sheets (2 pages each)</Text>
            <Btn label="−" onPress={() => setSheets((n) => Math.max(1, n - 1))} />
            <Text style={{ color: colors.text, fontWeight: '800', minWidth: 24, textAlign: 'center' }}>{sheets}</Text>
            <Btn label="+" onPress={() => setSheets((n) => Math.min(60, n + 1))} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {BINDER_COLORS.map((c) => (
              <Pressable key={c} onPress={() => setColor(c)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: color === c ? 3 : 1, borderColor: color === c ? colors.text : colors.border }} />
            ))}
          </View>
          {err ? <Text style={{ color: colors.red }}>{err}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn
              kind="gold"
              label="Create binder"
              onPress={() => {
                if (!name.trim()) return setErr('Give the binder a name.');
                const l = LAYOUTS[layout];
                const id = addBinder({ name: name.trim().slice(0, 40), color, sheets, rows: l.rows, cols: l.cols });
                setErr('');
                setName('');
                setMaking(false);
                setOpenId(id);
              }}
            />
            <Btn label="Cancel" onPress={() => { setMaking(false); setErr(''); }} />
          </View>
        </View>
      ) : (
        <Btn icon="book-outline" label="New binder" onPress={() => setMaking(true)} />
      )}
      {openId ? <BinderViewer binderId={openId} onClose={() => setOpenId(null)} onOpenCard={onOpenCard} /> : null}
    </Panel>
  );
}
