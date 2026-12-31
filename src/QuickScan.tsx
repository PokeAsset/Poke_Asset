// Full-screen card scanner: live camera, a card frame, a running total, a tray of scanned cards and a review list.
// How a scan works: the AI only READS the card (name, number, rarity). The price then comes from the card catalog, never from the AI.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';
import { Btn, PhotoData, notify, usePhoto } from './ui';
import { formatMoney, matchCards, priceDetail } from './api';
import { identifyBinder, identifyCard, identifyCardFast } from './server';
import { catalogConfirms, fastAccepted, guideCrop, isEnglishCard, scanTotal } from './scanlogic';
import { useBox } from './shoeboxStore';
import { addItem } from './shoebox';
import { Card } from './types';

type Status = 'ok' | 'unsure' | 'fake' | 'foreign' | 'notfound';
type Item = { id: string; card: Card | null; name: string; price: number | null; status: Status; note?: string };

const GOLD = colors.gold;
const priceOf = (c: Card): number | null => {
  const m = priceDetail(c).market;
  return typeof m === 'number' && m > 0 ? m : null;
};
let seq = 0;
const mk = (card: Card | null, name: string, status: Status, note?: string): Item => ({
  id: `q${Date.now()}-${seq++}`,
  card,
  name,
  price: card ? priceOf(card) : null,
  status,
  note,
});

/** Reads one card photo. Quick read first (600 px photo, three fields); the full read only runs when the quick one is not sure. */
async function readOne(p: PhotoData): Promise<Item> {
  try {
    const f = await identifyCardFast(p);
    if (f.cardName && f.cardNumber) {
      const m = await matchCards(f.cardName, f.cardNumber, f.setName, f.rarity, { total: f.printedTotal, special: f.special });
      if (fastAccepted(f, m)) return mk(m[0], m[0].name, 'ok');
    }
  } catch {
    // fall through to the full read
  }
  const g = await identifyCard(p);
  const found = g.name ? await matchCards(g.name, g.number, g.setName, null, { total: g.printedTotal, special: g.special }) : [];
  if (g.suspectFake && !catalogConfirms(g, found)) return mk(null, g.name ?? 'Unknown card', 'fake', (g.fakeReasons ?? [])[0]);
  if (!g.name) return mk(null, 'Not a card?', 'notfound', 'Could not read a card. Fill the frame and hold steady.');
  if (!isEnglishCard(g.language)) return mk(null, g.printedName || g.name, 'foreign', `${g.language} card. Open Price check for the catalog match.`);
  if (!found.length) return mk(null, g.name, 'notfound', 'Not found in the catalog.');
  return mk(found[0], found[0].name, (g.confidence ?? 0) < 0.8 ? 'unsure' : 'ok');
}

/** Reads a binder page: every card on it, priced from the catalog. */
async function readPage(p: PhotoData): Promise<Item[]> {
  const g = await identifyBinder(p);
  const slots = (g.cards ?? []).slice(0, 9);
  return Promise.all(
    slots.map(async (s): Promise<Item> => {
      try {
        const m = await matchCards(s.name, s.number ?? undefined, s.setName ?? undefined);
        return m[0] ? mk(m[0], m[0].name, (s.confidence ?? 0) >= 0.6 ? 'ok' : 'unsure') : mk(null, s.name, 'notfound', 'Not found in the catalog.');
      } catch {
        return mk(null, s.name, 'notfound');
      }
    }),
  );
}

export default function QuickScan({ visible, onClose, onOpenCard }: { visible: boolean; onClose: () => void; onOpenCard: (c: Card) => void }) {
  const videoRef = useRef<any>(null);
  const streamRef = useRef<any>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [camErr, setCamErr] = useState('');
  const [mode, setMode] = useState<'single' | 'binder'>('single');
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Item[] | null>(null);
  const [err, setErr] = useState('');
  const [review, setReview] = useState(false);
  const [, updateBox] = useBox();
  const picker = usePhoto();
  const hideTimer = useRef<any>(null);

  // Start and stop the camera with the screen.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    let dead = false;
    setCamErr('');
    const md = (navigator as any).mediaDevices;
    if (!md || !md.getUserMedia) {
      setCamErr('This browser cannot open the camera here. Choose a photo instead.');
      return;
    }
    md.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false })
      .then((s: any) => {
        if (dead) {
          s.getTracks().forEach((t: any) => t.stop());
          return;
        }
        streamRef.current = s;
        const v = videoRef.current;
        if (v) {
          v.srcObject = s;
          v.play?.().catch(() => {});
        }
      })
      .catch(() => setCamErr('The camera is off for this site. Allow the camera in your browser settings, or choose a photo.'));
    return () => {
      dead = true;
      if (streamRef.current) streamRef.current.getTracks().forEach((t: any) => t.stop());
      streamRef.current = null;
    };
  }, [visible]);

  // A photo picked from the library goes through the same reader.
  useEffect(() => {
    if (picker.photo) {
      const p = picker.photo;
      picker.clear();
      process(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picker.photo]);

  const guide = () => {
    const { w, h } = box;
    if (mode === 'binder') {
      const gw = w * 0.92;
      const gh = Math.min(h * 0.6, gw * 1.0);
      return { x: (w - gw) / 2, y: h * 0.2, w: gw, h: gh };
    }
    let gw = w * 0.78;
    let gh = (gw * 88) / 63;
    if (gh > h * 0.6) {
      gh = h * 0.6;
      gw = (gh * 63) / 88;
    }
    return { x: (w - gw) / 2, y: h * 0.2, w: gw, h: gh };
  };

  const grab = (): PhotoData | null => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !box.w) return null;
    const { sx, sy, sw, sh } = guideCrop(box.w, box.h, v.videoWidth, v.videoHeight, guide());
    const c = document.createElement('canvas');
    c.width = Math.min(sw, 1400);
    c.height = Math.max(1, Math.round((c.width * sh) / sw));
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.85);
    return { uri: url, base64: url.split(',')[1], mime: 'image/jpeg' };
  };

  const process = async (p: PhotoData) => {
    setBusy(true);
    setErr('');
    setLast(null);
    try {
      const got = mode === 'binder' ? await readPage(p) : [await readOne(p)];
      setItems((cur) => [...got.filter((i) => i.status !== 'notfound' || mode === 'single'), ...cur]);
      setLast(got);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setLast(null), 3500);
    } catch (e: any) {
      setErr(e?.message ?? 'Scan failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const shoot = () => {
    if (busy) return;
    const p = grab();
    if (!p) return setErr('The camera is not ready yet. Try again in a second.');
    process(p);
  };

  const total = scanTotal(items.filter((i) => i.status === 'ok' || i.status === 'unsure'));
  const addable = items.filter((i) => i.card && (i.status === 'ok' || i.status === 'unsure'));
  const g = box.w ? guide() : { x: 0, y: 0, w: 0, h: 0 };
  const top = last && last[0];

  const addAll = () => {
    updateBox((list) => addable.reduce((acc, i) => addItem(acc, i.card as Card, 'Near Mint'), list));
    notify('Added', `${addable.length} card${addable.length === 1 ? '' : 's'} added to your box.`);
    setItems([]);
    setReview(false);
  };

  const close = () => {
    setReview(false);
    onClose();
  };

  if (Platform.OS !== 'web') return null;
  const video = React.createElement('video', {
    ref: videoRef,
    autoPlay: true,
    playsInline: true,
    muted: true,
    style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', background: '#000' },
  } as any);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {!camErr ? video : null}

        {/* top bar: close, running total */}
        <View style={{ position: 'absolute', top: 14, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
          <Pressable onPress={close} hitSlop={12} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 }}>{formatMoney(total)}</Text>
          <View style={{ width: 40 }} />
        </View>

        {camErr ? (
          <View style={{ position: 'absolute', top: '30%', left: 24, right: 24, alignItems: 'center', gap: 14 }}>
            <Ionicons name="camera-outline" size={44} color="#8b95a5" />
            <Text style={{ color: '#fff', textAlign: 'center', fontSize: 16, lineHeight: 22 }}>{camErr}</Text>
            <Btn kind="gold" icon="images-outline" label="Choose a photo" onPress={picker.choose} />
          </View>
        ) : (
          <>
            {/* card frame */}
            <View pointerEvents="none" style={{ position: 'absolute', left: g.x, top: g.y, width: g.w, height: g.h, borderWidth: 2, borderColor: last ? 'transparent' : 'rgba(255,255,255,0.85)', borderRadius: 14 }} />
            {!top && !busy ? (
              <Text pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: g.y + g.h + 14, textAlign: 'center', color: '#fff', opacity: 0.85, fontSize: 14 }}>
                {mode === 'binder' ? 'Fit the whole binder page in the frame' : 'Fit the card in the frame, number at the bottom in view'}
              </Text>
            ) : null}
          </>
        )}

        {/* result: the card with its price on top, like a scan receipt */}
        {top ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: g.y, alignItems: 'center' }}>
            {last && last.length > 1 ? (
              <View style={{ backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', gap: 2 }}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{last.filter((i) => i.card).length} cards read</Text>
                <Text style={{ color: GOLD, fontSize: 24, fontWeight: '800' }}>+{formatMoney(scanTotal(last))}</Text>
              </View>
            ) : top.card ? (
              <View>
                <Image source={{ uri: top.card.images.large }} style={{ width: g.w, height: g.h, borderRadius: 12 }} resizeMode="contain" />
                <View style={{ position: 'absolute', alignSelf: 'center', bottom: g.h * 0.32, backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 24, paddingHorizontal: 20, paddingVertical: 8 }}>
                  <Text style={{ color: top.price != null ? '#fff' : '#cbd5e1', fontSize: 28, fontWeight: '800' }}>{top.price != null ? `+${formatMoney(top.price)}` : 'No price'}</Text>
                </View>
                <Text style={{ color: '#fff', textAlign: 'center', marginTop: 6, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 4 }}>
                  {top.name} · #{top.card.number} · {top.card.set.name}{top.status === 'unsure' ? ' (check it)' : ''}
                </Text>
              </View>
            ) : (
              <View style={{ backgroundColor: top.status === 'fake' ? 'rgba(232,86,111,0.92)' : 'rgba(0,0,0,0.78)', borderRadius: 18, padding: 16, maxWidth: g.w, gap: 4 }}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{top.status === 'fake' ? 'This looks like a fake' : top.name}</Text>
                {top.note ? <Text style={{ color: '#fff', textAlign: 'center' }}>{top.note}</Text> : null}
                {top.status === 'fake' ? <Text style={{ color: '#fff', textAlign: 'center', fontSize: 12 }}>No price shown for fakes. Screening of one photo only.</Text> : null}
              </View>
            )}
          </View>
        ) : null}

        {busy ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: g.y + g.h / 2 - 22, alignItems: 'center' }}>
            <View style={{ backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 24, paddingHorizontal: 20, paddingVertical: 12 }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{mode === 'binder' ? 'Reading the page…' : 'Reading the card…'}</Text>
            </View>
          </View>
        ) : null}
        {err ? <Text style={{ position: 'absolute', left: 20, right: 20, bottom: 250, color: '#ffb4c0', textAlign: 'center', fontSize: 14 }}>{err}</Text> : null}

        {/* tray of scanned cards */}
        {items.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, bottom: 164, maxHeight: 96 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'flex-end' }}>
            {items.map((i) => (
              <View key={i.id} style={{ width: 56, height: 78, borderRadius: 6, overflow: 'hidden', borderWidth: 1.5, borderColor: i.status === 'ok' ? 'rgba(255,255,255,0.7)' : i.status === 'fake' ? colors.red : colors.amber, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }}>
                {i.card ? <Image source={{ uri: i.card.images.small }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Ionicons name={i.status === 'fake' ? 'warning' : 'help'} size={22} color="#fff" />}
              </View>
            ))}
          </ScrollView>
        ) : null}

        {/* shutter */}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 84, alignItems: 'center' }}>
          <Pressable onPress={shoot} disabled={busy || !!camErr} style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: busy || camErr ? 0.4 : 1 }}>
            <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: '#fff' }} />
          </Pressable>
        </View>

        {/* bottom row: Single | Binder, and the review button */}
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 24, padding: 4 }}>
            {(['single', 'binder'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMode(m)} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: mode === m ? '#fff' : 'transparent' }}>
                <Text style={{ color: mode === m ? '#000' : '#fff', fontWeight: '800' }}>{m === 'single' ? 'Single' : 'Binder'}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setReview(true)} disabled={!items.length} style={{ backgroundColor: items.length ? GOLD : 'rgba(255,255,255,0.18)', borderRadius: 24, paddingHorizontal: 20, paddingVertical: 14 }}>
            <Text style={{ color: items.length ? '#1a1405' : 'rgba(255,255,255,0.6)', fontWeight: '800' }}>Review {items.length} card{items.length === 1 ? '' : 's'}</Text>
          </Pressable>
        </View>

        {/* review list */}
        {review ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingTop: 20 }}>
              <Pressable onPress={() => setReview(false)} hitSlop={12}>
                <Ionicons name="chevron-back" size={26} color={colors.text} />
              </Pressable>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>Review · {formatMoney(total)}</Text>
              <View style={{ width: 26 }} />
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              {items.map((i) => (
                <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: i.status === 'fake' ? colors.red : colors.border, borderRadius: 12, padding: 10 }}>
                  {i.card ? <Image source={{ uri: i.card.images.small }} style={{ width: 44, height: 62, borderRadius: 4 }} /> : <View style={{ width: 44, height: 62, borderRadius: 4, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={i.status === 'fake' ? 'warning' : 'help'} size={20} color={colors.muted} /></View>}
                  <Pressable style={{ flex: 1 }} disabled={!i.card} onPress={() => { if (i.card) { close(); onOpenCard(i.card); } }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{i.name}</Text>
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      {i.card ? `#${i.card.number} · ${i.card.set.name}` : i.note ?? ''}
                      {i.status === 'unsure' ? ' · check it' : ''}
                    </Text>
                    {i.card ? <Text style={{ color: GOLD, fontSize: 12 }}>Tap for full price details</Text> : null}
                  </Pressable>
                  <Text style={{ color: i.price != null ? colors.text : colors.muted, fontWeight: '800', fontSize: 17 }}>{i.status === 'fake' ? 'Fake?' : i.price != null ? formatMoney(i.price) : '—'}</Text>
                  <Pressable onPress={() => setItems((cur) => cur.filter((x) => x.id !== i.id))} hitSlop={10}>
                    <Ionicons name="close-circle" size={22} color={colors.muted} />
                  </Pressable>
                </View>
              ))}
              {!items.length ? <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 40 }}>No cards yet.</Text> : null}
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>Prices are TCGplayer market prices from the card catalog, for the normal printing in near mint. Holo and other printings, and card condition, change the real price.</Text>
            </ScrollView>
            <View style={{ padding: 16, gap: 8 }}>
              <Btn kind="gold" icon="add-circle-outline" label={`Add ${addable.length} to my box`} disabled={!addable.length} onPress={addAll} />
              <Btn icon="camera-outline" label="Keep scanning" onPress={() => setReview(false)} />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
