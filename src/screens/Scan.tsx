import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, Chip, Empty, GradientTitle, Loading, PageHead, PhotoSlot, Panel, Screen, usePhoto } from '../ui';
import { formatDate, formatMoney, matchCards } from '../api';
import { identifyCard, identifyCardFast, identifySealed, searchSealed, CardGuess, SealedGuess, SealedItem } from '../server';
import { Card, Condition } from '../types';
import { useBox } from '../shoeboxStore';
import { BoxItem, addItem, itemId, rate } from '../shoebox';
import { priceDetail, variantList } from '../api';
import { checkOffer } from '../offer';
import { ebaySoldUrl } from '../fallback';
import { Linking } from 'react-native';
import { GRADE_SHOW_MIN } from '../shoebox';
import { PlacesToSell } from '../PlacesToSell';
import { AlertBox, AskingBox, AuthPanel, ConfidenceBadge, ForeignMatch, TrendsPanel, Gauge, HistoryPanel, ListingPanel, SoldButton, TierPills, VintagePanel, WrongButton, useRawHistory } from '../PriceBits';
import { catalogConfirms, fastAccepted, isEnglishCard, mergeCandidates, variantFromGuess, orderByArtwork, priceConfidence, readsAgree, signatureDistance } from '../scanlogic';
import { imageSignature, photoSignature } from '../shrink';
import { readCardLocally } from '../ocr';
import { setHandoff } from '../gradeHandoff';
import { cardSummaryText, shareText } from '../share';
import { notify } from '../ui';
import { CardRow } from './CardDetail';
import QuickScan from '../QuickScan';

// The full-screen scanner opens by itself the first time the Scan tab is shown after the page loads.
let scannerAutoOpened = false;
const cameraPossible = () => Platform.OS === 'web' && typeof navigator !== 'undefined' && !!(navigator as any).mediaDevices?.getUserMedia;

function PhotoBox({ photo, emptyTitle, emptyText }: { photo: ReturnType<typeof usePhoto>; emptyTitle: string; emptyText: string }) {
  return (
    <Panel style={{ padding: 0, overflow: 'hidden', borderRadius: radius.lg }}>
      {photo.uri ? (
        <PhotoSlot uri={photo.uri} onPress={photo.choose} />
      ) : (
        <View style={{ height: 360, justifyContent: 'center' }}>
          <Empty icon="scan-outline" title={emptyTitle} text={emptyText} />
        </View>
      )}
    </Panel>
  );
}

const confText = (c?: number) =>
  c == null ? '' : c >= 0.8 ? 'High confidence' : c >= 0.5 ? 'Medium confidence — check the match' : 'Low confidence — check the match';

/** Photo frame with corner brackets, like a camera viewfinder. */
function Frame({ uri, onPress }: { uri: string | null; onPress: () => void }) {
  const c = { position: 'absolute' as const, width: 28, height: 28, borderColor: colors.muted };
  return (
    <Pressable onPress={onPress} style={{ height: 280, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
      ) : (
        <Text style={{ color: colors.muted, textAlign: 'center', paddingHorizontal: 30 }}>Fill the frame with the card and keep the number at the bottom in view.</Text>
      )}
      <View style={[c, { top: 14, left: 14, borderTopWidth: 3, borderLeftWidth: 3 }]} />
      <View style={[c, { top: 14, right: 14, borderTopWidth: 3, borderRightWidth: 3 }]} />
      <View style={[c, { bottom: 14, left: 14, borderBottomWidth: 3, borderLeftWidth: 3 }]} />
      <View style={[c, { bottom: 14, right: 14, borderBottomWidth: 3, borderRightWidth: 3 }]} />
    </Pressable>
  );
}

// Labels shown to people, and the condition each one is priced as.
const LOOKS: { label: string; cond: Condition }[] = [
  { label: 'Like New', cond: 'Near Mint' },
  { label: 'Lightly Played', cond: 'Lightly Played' },
  { label: 'Played', cond: 'Moderately Played' },
  { label: 'Damaged', cond: 'Damaged' },
];
const toNum = (t: string): number | null => {
  const n = Number(t.trim().replace(/^\$/, '').replace(/,/g, ''));
  return t.trim() === '' || isNaN(n) || n < 0 ? null : n;
};

/** Card scanner: photo -> the AI reads the card -> catalog match -> price sheet (value, price bands, where to sell). */
export default function Scan() {
  const nav = useNavigation<any>();
  const photo = usePhoto();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [guess, setGuess] = useState<CardGuess | null>(null);
  const [matches, setMatches] = useState<Card[] | null>(null);
  const [pickIdx, setPickIdx] = useState(0);
  const [cond, setCond] = useState<Condition>('Near Mint');
  const [offerText, setOfferText] = useState('');
  const [showOthers, setShowOthers] = useState(false);
  const [, updateBox] = useBox();
  const [added, setAdded] = useState(false);
  const [binder, setBinder] = useState(false);
  const [variant, setVariant] = useState<string | undefined>(undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  const [crossPrice, setCrossPrice] = useState<number | null>(null);
  const [binderAdded, setBinderAdded] = useState<string[]>([]);
  const [pick, setPick] = useState<Card[] | null>(null);
  const [note, setNote] = useState('');
  const [typeOpen, setTypeOpen] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [typedNum, setTypedNum] = useState('');
  const [localRead, setLocalRead] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!scannerAutoOpened && cameraPossible()) {
      scannerAutoOpened = true;
      setScannerOpen(true);
    }
  }, []);

  /** A card tapped in the scanner's review list opens the full price sheet below. */
  const openFromScanner = (c: Card) => {
    resetResult();
    photo.clear();
    setGuess({ name: c.name, number: c.number, setName: c.set.name, confidence: 1 });
    setMatches([c]);
  };

  const resetResult = () => {
    setError('');
    setGuess(null);
    setMatches(null);
    setAdded(false);
    setPickIdx(0);
    setVariant(undefined);
    setOfferText('');
    setShowOthers(false);
    setPick(null);
    setNote('');
    setLocalRead(false);
  };

  /** Puts the candidates in order of how much their artwork looks like the photo. Only reorders when every picture could be compared. */
  const rankByArt = async (cands: Card[]): Promise<Card[]> => {
    try {
      if (!photo.photo || cands.length < 2) return cands;
      const mine = await photoSignature(photo.photo);
      if (!mine) return cands;
      const sigs = await Promise.all(cands.map((c) => imageSignature(c.images.small)));
      const order = orderByArtwork(sigs.map((s) => (s ? signatureDistance(mine, s) : null)));
      return order ? order.map((i) => cands[i]) : cands;
    } catch {
      return cands;
    }
  };

  const identify = async () => {
    if (!photo.photo) return;
    setBusy(true);
    resetResult();
    try {
      // First try reading the card right on this device (free, no AI scan used).
      setNote('Reading the card on your device…');
      const local = await readCardLocally(photo.photo);
      if (local) {
        const top = local.cards[0];
        setGuess({ name: top.name, number: top.number, setName: top.set.name, confidence: 0.92, notes: 'Read on your device' });
        setMatches(local.cards);
        setLocalRead(true);
        return;
      }
      // Quick read first: a small 600 px photo, and the AI returns only name, number and rarity.
      setNote('Reading the card…');
      try {
        const fast = await identifyCardFast(photo.photo);
        if (fast.cardName && fast.cardNumber) {
          const fm = await matchCards(fast.cardName, fast.cardNumber, fast.setName, fast.rarity, { total: fast.printedTotal, special: fast.special });
          if (fastAccepted(fast, fm)) {
            setGuess({ name: fast.cardName, number: fast.cardNumber, rarity: fast.rarity ?? undefined, confidence: 0.9, notes: 'Quick read' });
            setMatches(fm);
            return;
          }
        }
      } catch {
        // the quick read failed or found nothing sure: fall through to the full read below
      }
      setNote('Looking closer…');
      let g1 = await identifyCard(photo.photo);
      let m1: Card[] = g1.name ? await matchCards(g1.name, g1.number, g1.setName, null, { total: g1.printedTotal, special: g1.special }) : [];
      // The catalog has a card with this exact name, number and set total: it is real, so drop a "fake" guess.
      if (g1.suspectFake && catalogConfirms(g1, m1)) g1 = { ...g1, suspectFake: false, fakeReasons: [] };
      setGuess(g1);
      // Unsure? Read the small print a second time. Only trust the card if both reads agree.
      const unsure = !!g1.name && !g1.suspectFake && ((g1.confidence ?? 0) < 0.85 || m1.length === 0);
      if (unsure) {
        setNote('Double-checking the small print…');
        let g2: CardGuess | null = null;
        try {
          g2 = await identifyCard(photo.photo, 2);
        } catch {
          g2 = null;
        }
        if (g2?.name) {
          if (readsAgree(g1, g2)) {
            const merged: CardGuess = { ...g1, number: g1.number ?? g2.number, setName: g1.setName ?? g2.setName, printedTotal: g1.printedTotal ?? g2.printedTotal, confidence: Math.max(g1.confidence ?? 0, g2.confidence ?? 0) };
            setGuess(merged);
            m1 = await matchCards(merged.name as string, merged.number, merged.setName, null, { total: merged.printedTotal, special: merged.special ?? g2.special });
          } else {
            const m2 = await matchCards(g2.name, g2.number, g2.setName, null, { total: g2.printedTotal, special: g2.special ?? g1.special });
            const cands = await rankByArt(mergeCandidates(m1.slice(0, 3), m2.slice(0, 3)).slice(0, 5));
            if (cands.length) {
              setMatches(cands);
              setPick(cands.slice(0, 3));
              return;
            }
          }
        }
      }
      setMatches(m1);
    } catch (e: any) {
      setError(e?.message ?? 'Scan failed. Try again.');
    } finally {
      setNote('');
      setBusy(false);
    }
  };

  /** No photo needed: look the card up by what you type. Uses none of your daily scans. */
  const lookUpTyped = async () => {
    const n = typedName.trim();
    if (n.length < 2) return setError('Type the card name, like Charizard.');
    setBusy(true);
    resetResult();
    try {
      setGuess({ name: n, number: typedNum.trim() || null, setName: null, confidence: 1 });
      setMatches(await matchCards(n, typedNum.trim() || null, null));
    } catch (e: any) {
      setError(e?.message ?? 'Could not look that up. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Read the card as soon as a photo is added.
  useEffect(() => {
    if (photo.photo) identify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.photo]);

  // Binder mode: a confident match is added straight to the box (once per photo). Unsure matches wait for you.
  const autoDone = React.useRef<string | null>(null);
  useEffect(() => {
    if (!binder || !matches || !matches.length || pick || !photo.uri || autoDone.current === photo.uri) return;
    if ((guess?.confidence ?? 0) < 0.8 || guess?.suspectFake) return;
    autoDone.current = photo.uri;
    updateBox((p) => addItem(p, matches[0], 'Near Mint'));
    setBinderAdded((l) => [...l, `${matches[0].name} #${matches[0].number}`]);
    setAdded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binder, matches, guess]);

  const nextCard = () => {
    photo.clear();
    setGuess(null);
    setMatches(null);
    setAdded(false);
    setOfferText('');
    setError('');
    setPick(null);
    setNote('');
  };

  const card = matches && matches.length && !pick ? matches[Math.min(pickIdx, matches.length - 1)] : null;
  useEffect(() => setCrossPrice(null), [card?.id]);
  const hist = useRawHistory(card);
  const foreign = !isEnglishCard(guess?.language) && !localRead;
  // The reader saw a 1st Edition stamp or holo foil: pre-select that printing's price (the chips still let the person change it).
  useEffect(() => {
    if (!card || !guess || variant !== undefined) return;
    const v = variantFromGuess(guess, variantList(card).map((x) => x.key));
    if (v) setVariant(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, guess]);
  const printings = card ? variantList(card).filter((v) => v.market != null) : [];
  const item: BoxItem | null = useMemo(() => (card ? { id: itemId(card, cond, variant), card, qty: 1, condition: cond, variant } : null), [card, cond, variant]);
  const r = useMemo(() => (item ? rate(item) : null), [item]);
  const offer = toNum(offerText);
  const result = r && r.unit != null && offer != null ? checkOffer(offer, r.unit) : null;
  const kindColor = (k: string) => (k === 'verylow' || k === 'low' ? colors.red : k === 'fair' ? colors.amber : k === 'high' ? colors.gold : colors.green);

  return (
    <Screen>
      <GradientTitle size={34}>Scan a card, get its price</GradientTitle>
      {cameraPossible() ? <Btn kind="gold" icon="scan-outline" label="Open the full-screen scanner" onPress={() => setScannerOpen(true)} /> : null}
      <QuickScan visible={scannerOpen} onClose={() => setScannerOpen(false)} onOpenCard={openFromScanner} />
      <Frame uri={photo.uri} onPress={photo.choose} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Btn kind="gold" label="Take photo" icon="camera-outline" onPress={photo.shoot} /></View>
        <View style={{ flex: 1 }}><Btn label="Choose photo" icon="images-outline" onPress={photo.choose} /></View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Chip label={binder ? 'Auto-add: ON' : 'Auto-add: off'} active={binder} onPress={() => { setBinder(!binder); autoDone.current = null; }} />
        <Text style={{ color: colors.muted, flex: 1, fontSize: 13 }}>
          {binder ? `Each clear scan is added to your box automatically. ${binderAdded.length} added so far.` : 'Turn on to add every scan to your box without tapping.'}
        </Text>
      </View>
      {binder && binderAdded.length ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.green, fontWeight: '700' }}>Added: {binderAdded[binderAdded.length - 1]}</Text>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn kind="gold" icon="scan-outline" label="Scan next card" onPress={nextCard} />
            <Btn icon="archive-outline" label={`Open my box (${binderAdded.length})`} onPress={() => nav.navigate('Shoebox')} />
          </View>
        </View>
      ) : null}
      <Btn icon="grid-outline" label="Scan a whole binder page (9 cards)" onPress={() => nav.navigate('BinderScan')} />
      {photo.error ? <Text style={{ color: colors.red }}>{photo.error}</Text> : null}
      {busy ? <Loading /> : null}
      {busy ? <Text style={{ color: colors.muted, textAlign: 'center' }}>{note || 'Reading the card…'}</Text> : null}
      <Pressable onPress={() => setTypeOpen(!typeOpen)}>
        <Text style={{ color: colors.gold, fontWeight: '700' }}>{typeOpen ? 'Hide typing' : 'No photo? Type the card instead (uses no scans)'}</Text>
      </Pressable>
      {typeOpen ? (
        <Panel style={{ gap: 8 }}>
          <TextInput value={typedName} onChangeText={setTypedName} placeholder="Card name, like Charizard" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 16 }} />
          <TextInput value={typedNum} onChangeText={setTypedNum} placeholder="Number at the bottom, like 4/102 (optional)" placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 16 }} />
          <Btn kind="gold" icon="search" label="Look it up" disabled={busy} onPress={lookUpTyped} />
        </Panel>
      ) : null}
      {localRead && card ? <Text style={{ color: colors.green, fontSize: 13 }}>Read on your device. No AI scan was used.</Text> : null}
      {guess?.name && !busy && !isEnglishCard(guess.language) && !localRead ? <ForeignMatch guess={guess} /> : null}
      {pick ? (
        <Panel style={{ gap: 10, borderWidth: 1, borderColor: colors.amber }}>
          <Text style={{ color: colors.amber, fontSize: 18, fontWeight: '800' }}>Not sure which card this is</Text>
          <Text style={{ color: colors.muted }}>Two reads of the photo disagreed. Tap your card:</Text>
          {pick.map((c) => (
            <Pressable key={c.id} onPress={() => { setMatches([c, ...(matches ?? []).filter((x) => x.id !== c.id)]); setPickIdx(0); setPick(null); setVariant(undefined); setAdded(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={{ uri: c.images.small }} style={{ width: 52, height: 73, borderRadius: 4 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{c.name}</Text>
                <Text style={{ color: colors.muted }}>{c.set.name} · #{c.number}</Text>
              </View>
            </Pressable>
          ))}
          <Pressable onPress={() => { setPick(null); setMatches(null); setTypeOpen(true); }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>None of these: type it instead</Text>
          </Pressable>
        </Panel>
      ) : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}
      {guess?.suspectFake ? (
        <Panel style={{ gap: 6, borderWidth: 1, borderColor: colors.red }}>
          <Text style={{ color: colors.red, fontSize: 20, fontWeight: '800' }}>This looks like a fake card</Text>
          {guess.name ? <Text style={{ color: colors.text }}>It is printed as "{guess.name}", but it does not look like a real card.</Text> : null}
          {(guess.fakeReasons ?? []).map((x) => <Text key={x} style={{ color: colors.text }}>• {x}</Text>)}
          <Text style={{ color: colors.muted, fontSize: 12 }}>A fake has no collector value, so no price is shown. This is a screening of one photo. If you paid for it, ask for a refund.</Text>
        </Panel>
      ) : null}
      {guess && !guess.name && !guess.suspectFake ? <Text style={{ color: colors.text }}>It could not read a Pokémon card in this photo. Try a clearer, straight-on photo of the whole card. If you think it may be fake, run the check below.</Text> : null}
      {matches && matches.length === 0 && !guess?.suspectFake ? <Text style={{ color: colors.muted }}>No catalog card matched. This can happen with a fake or fan-made card, so the check below runs automatically.</Text> : null}
      {guess && !busy && photo.photo && (guess.suspectFake || (!card && (!guess.name || (matches && matches.length === 0)))) ? (
        <AuthPanel photo={photo.photo} hint={guess.name ?? undefined} autoRun />
      ) : null}

      {card && r && !guess?.suspectFake ? (
        <Panel style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Image source={{ uri: card.images.small }} style={{ width: 70, height: 98, borderRadius: 6 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{card.name}</Text>
              <Text style={{ color: colors.muted }}>{card.number}/{card.set.printedTotal ?? '?'} ({card.set.name})</Text>
              {guess?.confidence != null && guess.confidence < 0.8 ? <Text style={{ color: colors.amber, fontSize: 13 }}>Check that this is your card.</Text> : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {LOOKS.map((l) => (
              <Chip key={l.label} label={l.label} active={cond === l.cond} onPress={() => setCond(l.cond)} />
            ))}
          </View>

          {printings.length > 1 ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Printing (holo, 1st Edition, etc.)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {printings.map((v) => (
                  <Chip key={v.key} label={`${v.label} · ${formatMoney(v.market)}`} active={variant === v.key} onPress={() => setVariant(v.key)} />
                ))}
              </View>
            </View>
          ) : null}
          <VintagePanel card={card} />

          {foreign ? (
            <View style={{ gap: 8, borderWidth: 1, borderColor: colors.amber, borderRadius: radius.md, padding: 12 }}>
              <Text style={{ color: colors.amber, fontWeight: '800', fontSize: 16 }}>This looks like a {guess?.language} card</Text>
              <Text style={{ color: colors.text, lineHeight: 21 }}>
                The price below is for the English version of this card. {guess?.language} cards sell in their own market and can be worth much more or much less, so do not use this number to judge an offer.
              </Text>
              <Btn icon="receipt-outline" label={`See ${guess?.language} sold listings on eBay`} onPress={() => Linking.openURL(ebaySoldUrl(`${card.name} ${guess?.language} ${(card.number ?? '').split('/')[0]}`)).catch(() => {})} />
            </View>
          ) : null}
          <View>
            <Text style={{ color: colors.muted }}>{foreign ? 'English version value (not this card)' : 'Market value'}</Text>
            <Text style={{ color: colors.text, fontSize: 40, fontWeight: '800' }}>{r.unit == null ? 'No price yet' : formatMoney(r.unit)}</Text>
          </View>
          {r.unit != null ? <TierPills value={r.unit} /> : <AskingBox card={card} />}
          {r.unit != null ? <ConfidenceBadge conf={priceConfidence(card, variant, hist.typical, Date.now(), crossPrice)} market={r.market} /> : null}
          {r.unit != null && hist.typical ? <Text style={{ color: colors.muted, fontSize: 13 }}>Typical price over the last month: {formatMoney(hist.typical.value)} (Near Mint, from {hist.typical.n} readings).</Text> : null}

          {r.unit != null && isEnglishCard(guess?.language) ? <TrendsPanel name={card.name} number={card.number} setName={card.set.name} total={card.set.printedTotal} price={priceDetail(card, variant).market} condition={cond} onData={(t) => setCrossPrice(t?.rawUsdMarket ?? null)} /> : null}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 2 }} />
          {r.unit != null ? <PlacesToSell price={r.unit} condition={cond} cardName={card.name} /> : null}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 2 }} />
          {r.unit != null ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Did someone make you an offer?</Text>
              <TextInput
                value={offerText}
                onChangeText={setOfferText}
                keyboardType="decimal-pad"
                placeholder="Offer in dollars, like 25"
                placeholderTextColor={colors.muted}
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 18 }}
              />
              {result ? <Gauge ratio={result.ratio} color={kindColor(result.kind)} label={result.headline} /> : <Gauge ratio={0.6} color={colors.muted} label="Type an offer to see where it lands" />}
              {result ? <Text style={{ color: colors.text }}>{result.text}</Text> : null}
            </View>
          ) : null}
          <Btn
            kind="gold"
            icon="add"
            label={added ? 'Added to your box' : foreign ? 'Add to My Box (counted at English price)' : 'Add to My Box'}
            onPress={() => {
              updateBox((p) => addItem(p, card, cond, variant));
              setAdded(true);
            }}
          />
          <Pressable onPress={() => setMoreOpen(!moreOpen)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>More tools</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{moreOpen ? 'Hide ▲' : 'Grading, listing help, alerts ▼'}</Text>
          </Pressable>
          {moreOpen ? (
            <View style={{ gap: 14 }}>
          {r.unit != null && (priceDetail(card, variant).market ?? 0) >= GRADE_SHOW_MIN ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <View style={{ borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: r.verdict === 'grade' ? colors.green : colors.border }}>
                <Text style={{ color: r.verdict === 'grade' ? colors.green : colors.muted, fontWeight: '800', fontSize: 13 }}>
                  Worth grading? {r.verdict === 'grade' ? 'Maybe, check it' : 'Probably not'}
                </Text>
              </View>
              <Btn kind="gold" label="Is this card worth grading?" icon="speedometer-outline" onPress={() => { setHandoff(card, photo.photo); nav.navigate('Tabs', { screen: 'GradeTab', params: { card } }); }} />
            </View>
          ) : null}

          {r.unit != null ? <HistoryPanel busy={hist.busy} points={hist.points} /> : null}

          <AuthPanel photo={photo.photo} hint={`${card.name} ${card.set.name} #${card.number}`} />

          {r.unit != null ? <ListingPanel card={card} condition={cond} value={r.unit} printing={printings.find((v) => v.key === variant)?.label} offer={offer} /> : null}

          {r.unit != null ? <AlertBox card={card} market={r.market} /> : null}

          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <SoldButton card={card} />
            {r.unit != null ? (
              <Btn
                icon="share-outline"
                label="Share this price"
                onPress={async () => {
                  const out = await shareText('Card price', cardSummaryText(card.name, card.set.name, card.number, cond, r.unit as number));
                  if (out === 'copied') notify('Copied', 'The price summary is copied. Paste it into a message.');
                  else if (out === 'failed') notify('Could not share', 'Try again in your browser.');
                }}
              />
            ) : null}
          </View>
          {matches && matches.length > 1 ? (
            <View style={{ gap: 6 }}>
              <Pressable onPress={() => setShowOthers(!showOthers)}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{showOthers ? 'Hide other matches' : 'Not your card? See other matches'}</Text>
              </Pressable>
              {showOthers
                ? matches.slice(0, 8).map((c, i) => (
                    <Pressable key={c.id} onPress={() => { setPickIdx(i); setVariant(undefined); setShowOthers(false); setAdded(false); }}>
                      <Text style={{ color: i === pickIdx ? colors.gold : colors.text, paddingVertical: 4 }}>{c.name} · {c.set.name} #{c.number}</Text>
                    </Pressable>
                  ))
                : null}
            </View>
          ) : null}
            </View>
          ) : null}
          <WrongButton said={`${card.name} | ${card.set.name} | #${card.number}`} how={`read as ${guess?.name ?? 'typed'} ${guess?.number ?? ''}, confidence ${guess?.confidence ?? '?'}`} />
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Estimates from TCGplayer Near Mint market prices, lowered for condition by a rule of thumb. Not sold prices, and not an offer.
          </Text>
        </Panel>
      ) : null}
    </Screen>
  );
}

/** Sealed scanner: photo -> Gemini reads the box -> sealed product search -> price. */
export function SealedScan() {
  const photo = usePhoto();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [guess, setGuess] = useState<SealedGuess | null>(null);
  const [items, setItems] = useState<SealedItem[] | null>(null);
  const [priceError, setPriceError] = useState('');

  const identify = async () => {
    if (!photo.photo) return;
    setBusy(true);
    setError('');
    setPriceError('');
    setGuess(null);
    setItems(null);
    try {
      const g = await identifySealed(photo.photo);
      setGuess(g);
      if (g.productName) {
        try {
          setItems(await searchSealed(g.productName));
        } catch (e: any) {
          setPriceError(e?.message ?? 'Could not look up prices.');
        }
      }
    } catch (e: any) {
      setError(e?.message ?? 'Scan failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <PageHead
        eyebrow="Sealed scanner"
        title="Scan a box, tin or bundle"
        text="Photograph the front of any sealed Pokémon product. The AI reads the packaging and we look up the product and its market price."
      />
      <PhotoBox photo={photo} emptyTitle="No packaging photo yet" emptyText="Include the front of the box where the product name and set are printed." />
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <Btn kind="gold" label="Take photo" icon="camera-outline" onPress={photo.shoot} />
        <Btn label="Choose photo" icon="images-outline" onPress={photo.choose} />
      </View>
      {photo.error ? <Text style={{ color: colors.red }}>{photo.error}</Text> : null}
      {photo.uri ? (
        <Btn kind="gold" label={busy ? 'Reading the box…' : 'Identify'} icon="search" disabled={busy} onPress={identify} />
      ) : null}
      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}
      {guess ? (
        <Panel style={{ gap: 6 }}>
          <Text style={{ color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>WHAT THE AI READ</Text>
          <Text style={{ color: colors.text, fontSize: 18 }}>
            {guess.productName ?? 'It could not read a Pokémon product in this photo.'}
          </Text>
          {guess.productName ? (
            <Text style={{ color: colors.muted }}>
              {[guess.setName, guess.productType, guess.language].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <Text style={{ color: colors.muted }}>
            {confText(guess.confidence)} {guess.notes ? `· ${guess.notes}` : ''}
          </Text>
        </Panel>
      ) : null}
      {priceError ? <Text style={{ color: colors.red, lineHeight: 22 }}>{priceError}</Text> : null}
      {items ? (
        <Panel style={{ gap: 12 }}>
          {items.length === 0 ? (
            <Text style={{ color: colors.muted }}>No sealed product matched that name. Try the Sealed products page and search by set.</Text>
          ) : (
            items.slice(0, 8).map((p, i) => (
              <View key={`${p.id ?? p.name}-${i}`} style={{ gap: 2 }}>
                <Text style={{ color: colors.text, fontSize: 17 }}>{p.name}</Text>
                <Text style={{ color: colors.muted }}>
                  {[p.setName, p.type].filter(Boolean).join(' · ')}
                  {p.updatedAt ? ` · updated ${formatDate(p.updatedAt)}` : ''}
                </Text>
                <Text style={{ color: colors.text, fontWeight: '700' }}>
                  Market {formatMoney(p.market)}
                  {p.low != null ? ` · Low ${formatMoney(p.low)}` : ''}
                </Text>
              </View>
            ))
          )}
        </Panel>
      ) : null}
    </Screen>
  );
}
