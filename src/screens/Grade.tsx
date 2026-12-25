import { NearbySell, TierPills } from '../PriceBits';
import { gradeValue } from '../gradeValue';
import { decide } from '../decision';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Text, TextInput, View } from 'react-native';
import { colors, mono, radius } from '../theme';
import { Btn, Body, Eyebrow, Loading, PageHead, PhotoSlot, Panel, Screen, SearchBox, usePhoto } from '../ui';
import { formatMoney, formatSigned, marketPrice } from '../api';
import { fetchGraded, gradePhotos, GradeRead } from '../server';
import { GradePrices, worthGrading } from '../gradeMath';
import { Borders, estimate, observationFromRead, ratioText, worstShare } from '../psaModel';
import FeedbackBox from '../FeedbackBox';
import { useStore } from '../store';
import { Card } from '../types';
import { useCardSearch } from './Home';
import { useFocusEffect } from '@react-navigation/native';
import { takeHandoff } from '../gradeHandoff';

const inputStyle = () => ({
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: radius.pill,
  paddingHorizontal: 16,
  paddingVertical: 12,
  color: colors.text,
  fontSize: 16,
  flex: 1,
});

const toNum = (s: string): number | null => {
  const t = s.trim().replace(/^\$/, '');
  if (t === '') return null;
  const n = Number(t);
  return isNaN(n) || n < 0 ? null : n;
};

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ color: colors.muted, width: 120 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="$"
        placeholderTextColor={colors.muted}
        style={inputStyle()}
      />
    </View>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

function Num({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={colors.muted}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 10, color: colors.text, fontSize: 16 }}
      />
    </View>
  );
}

const faceBorders = (f: { l: string; r: string; t: string; b: string }): Borders | null => {
  const v = [f.l, f.r, f.t, f.b].map((x) => (x.trim() === '' ? NaN : Number(x)));
  return v.some((x) => isNaN(x) || x < 0) ? null : { left: v[0], right: v[1], top: v[2], bottom: v[3] };
};

const gradeColor = (g: number) => (g >= 9 ? colors.green : g >= 7 ? colors.amber : colors.red);

export default function Grade({ route }: any) {
  const { extras, setExtras } = useStore();
  const front = usePhoto();
  const back = usePhoto();
  const closeups = [usePhoto(), usePhoto(), usePhoto()];
  const ready = !!front.photo && !!back.photo;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [read, setRead] = useState<GradeRead | null>(null);
  const [mf, setMf] = useState({ l: '', r: '', t: '', b: '' });
  const [mb, setMb] = useState({ l: '', r: '', t: '', b: '' });

  const search = useCardSearch();
  const [changing, setChanging] = useState(false);
  const [card, setCard] = useState<Card | null>(route?.params?.card ?? null);
  const [prices, setPrices] = useState({ raw: '', p10: '', p9: '', p8: '', p7: '' });
  const [cost, setCost] = useState('25');
  const [fee, setFee] = useState('13');
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState('');
  const [showResult, setShowResult] = useState(false);

  // fill the price boxes from whatever is stored for the chosen card
  useEffect(() => {
    if (!card) return;
    const v = extras[card.id]?.values ?? {};
    const p = (k: string) => (v[k] ? String(v[k].price) : '');
    const raw = marketPrice(card);
    setPrices((old) => ({
      raw: raw != null ? String(raw) : old.raw,
      p10: p('PSA 10') || old.p10,
      p9: p('PSA 9') || old.p9,
      p8: p('PSA 8') || old.p8,
      p7: p('PSA 7') || old.p7,
    }));
  }, [card, extras]);

  // Coming from a scan: use that card and its front photo, so only the back photo is left to add.
  useFocusEffect(
    React.useCallback(() => {
      const h = takeHandoff();
      if (!h) return;
      setCard(h.card);
      setChanging(false);
      setRead(null);
      setShowResult(false);
      setError('');
      front.set(h.front);
      back.clear();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const pick = (p: ReturnType<typeof usePhoto>) => () =>
    Platform.OS === 'web'
      ? p.choose()
      : Alert.alert('Add photo', undefined, [
          { text: 'Take photo', onPress: p.shoot },
          { text: 'Choose from library', onPress: p.choose },
          { text: 'Cancel', style: 'cancel' },
        ]);

  const run = async () => {
    if (!front.photo || !back.photo) return;
    setBusy(true);
    setError('');
    setRead(null);
    setShowResult(false);
    try {
      const photos = [front.photo, back.photo, ...closeups.map((c) => c.photo).filter((x): x is NonNullable<typeof x> => !!x)];
      setRead(await gradePhotos(photos));
    } catch (e: any) {
      setError(e?.message ?? 'Grade estimate failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const lookup = async () => {
    if (!card) return;
    setFetching(true);
    setFetchMsg('');
    try {
      const got = await fetchGraded(card);
      if (got) {
        setExtras(card.id, got);
        setFetchMsg(Object.keys(got.values).length ? 'Graded prices filled in from recent eBay sales.' : 'No graded sales found; type prices in yourself.');
      } else {
        setFetchMsg('The price service has no match for this card; type prices in yourself.');
      }
    } catch (e: any) {
      setFetchMsg(e?.notConfigured ? 'Graded price lookup is off until the price key is added on the server. Type prices in yourself.' : e?.message ?? 'Lookup failed.');
    } finally {
      setFetching(false);
    }
  };

  // As soon as there is a card and a grade, fetch its graded prices once and show the answer without another tap.
  const autoFetched = React.useRef<string | null>(null);
  useEffect(() => {
    if (!read || !card || autoFetched.current === card.id) return;
    autoFetched.current = card.id;
    if (!extras[card.id]) lookup();
    setShowResult(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, card?.id]);

  const closeupCount = closeups.filter((c) => !!c.photo).length;
  const mfKey = JSON.stringify([mf, mb]);
  const aiObs = useMemo(() => (read ? observationFromRead(read, closeupCount) : null), [read, closeupCount]);
  const est = useMemo(() => {
    if (!read) return null;
    const measured = { front: faceBorders(mf), back: faceBorders(mb) };
    return estimate(observationFromRead(read, closeupCount, measured));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, closeupCount, mfKey]);
  const odds = est?.odds ?? null;
  const measuredNow = !!(faceBorders(mf) || faceBorders(mb));
  const aiFront = ratioText(worstShare(aiObs?.front ?? null));
  const gp: GradePrices = {
    raw: toNum(prices.raw),
    psa10: toNum(prices.p10),
    psa9: toNum(prices.p9),
    psa8: toNum(prices.p8),
    psa7: toNum(prices.p7),
  };
  const dec = est
    ? decide({
        raw: gp.raw,
        graded: { psa10: gp.psa10, psa9: gp.psa9, psa8: gp.psa8, psa7: gp.psa7 },
        grade: { likely: est.grade, low: est.low, high: est.high },
        odds: est.odds,
        photoConfidence: read?.confidence,
        sellFeePct: toNum(fee) ?? 13,
        gradingCost: toNum(cost) ?? 25,
      })
    : null;
  const gv = est ? gradeValue(est.grade, gp, toNum(cost) ?? 0, toNum(fee) ?? 0) : null;
  const result = odds && showResult ? worthGrading({ prices: gp, odds, gradingCost: toNum(cost) ?? 0, sellFeePct: toNum(fee) ?? 0 }) : null;

  const verdictText = { worth: 'Worth grading', marginal: 'Marginal — small expected gain', not: 'Not worth grading' };
  const verdictColor = (v: 'worth' | 'marginal' | 'not') => (v === 'worth' ? colors.green : v === 'marginal' ? colors.amber : colors.red);

  return (
    <Screen>
      <PageHead
        eyebrow="PokéGrade AI"
        title="Estimate a grade before you submit"
        text="Upload the front and back of one card. The app lists what it can see in centering, corners, edges and surface, then works out a PSA-style grade from PSA's published grading standards, and tells you if grading it is likely to make money."
      />
      {card ? (
        <Panel border={colors.gold} style={{ gap: 4 }}>
          <Text style={{ color: colors.gold, fontWeight: '800' }}>Checking this card</Text>
          <Text style={{ color: colors.text, fontSize: 17 }}>{card.name} · {card.set.name} #{card.number}</Text>
          {front.photo && !back.photo ? <Text style={{ color: colors.muted }}>Your scan photo is the front. Add a photo of the back, then tap Estimate grade.</Text> : null}
        </Panel>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Panel style={{ flex: 1, padding: 14 }}>
          <PhotoSlot label="FRONT" uri={front.uri} onPress={pick(front)} />
        </Panel>
        <Panel style={{ flex: 1, padding: 14 }}>
          <PhotoSlot label="BACK" uri={back.uri} onPress={pick(back)} />
        </Panel>
      </View>
      <Panel style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Eyebrow>Close-ups (optional)</Eyebrow>
          <Text
            style={{ color: colors.gold, fontSize: 17, fontWeight: '600' }}
            onPress={() => {
              const next = closeups.find((c) => !c.uri);
              if (next) pick(next)();
            }}
          >
            Add
          </Text>
        </View>
        <Body style={{ fontSize: 16 }}>Angled or macro shots of corners, edges and the holo surface improve the read considerably.</Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {closeups.map((c, i) =>
            c.uri ? (
              <View key={i} style={{ flex: 1, height: 90 }}>
                <PhotoSlot uri={c.uri} onPress={c.clear} />
              </View>
            ) : null,
          )}
        </View>
      </Panel>
      {front.error || back.error ? <Text style={{ color: colors.red }}>{front.error || back.error}</Text> : null}
      <Btn
        kind="gold"
        label={busy ? 'Reading the photos…' : ready ? 'Estimate grade' : 'Add front and back to continue'}
        disabled={busy}
        onPress={ready ? run : undefined}
      />
      {busy ? <Loading /> : null}
      {error ? <Text style={{ color: colors.red, lineHeight: 22 }}>{error}</Text> : null}

      {read && est ? (
        <>
          <Panel style={{ gap: 14 }} border={gradeColor(est.grade)}>
            <Eyebrow>PSA-style estimate</Eyebrow>
            <Text style={{ color: gradeColor(est.grade), fontSize: 34, fontWeight: '800' }}>Most likely PSA {est.grade}</Text>
            <Text style={{ color: colors.text, fontSize: 16 }}>
              {est.low === est.high ? `Very likely PSA ${est.low}.` : `Probably between PSA ${est.low} and PSA ${est.high} (about 8 in 10 chance).`}
            </Text>
            {read.summary ? <Text style={{ color: colors.muted, lineHeight: 22 }}>{read.summary}</Text> : null}
            <View style={{ gap: 8 }}>
              {([
                ['PSA 10', est.odds.g10],
                ['PSA 9', est.odds.g9],
                ['PSA 8', est.odds.g8],
                ['PSA 7', est.odds.g7],
                ['PSA 6 or lower', est.odds.low],
              ] as [string, number][]).map(([label, v]) => (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ color: colors.text, width: 110, fontSize: 15 }}>{label}</Text>
                  <View style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.border, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.max(v > 0 ? 2 : 0, Math.round(v * 100))}%`, height: 12, backgroundColor: colors.gold }} />
                  </View>
                  <Text style={{ color: colors.text, width: 44, textAlign: 'right', fontFamily: mono }}>{pct(v)}</Text>
                </View>
              ))}
            </View>
          </Panel>

          {gv ? (
            <Panel style={{ gap: 12 }} border={gv.netGain != null ? (gv.netGain > 0 ? colors.green : colors.red) : colors.border}>
              <Eyebrow>What this grade is worth</Eyebrow>
              {dec ? (
                <View style={{ gap: 6, borderRadius: radius.md, padding: 12, backgroundColor: colors.tintSlot, borderWidth: 1, borderColor: dec.action === 'grade' ? colors.green : dec.action === 'keep' ? colors.border : colors.amber }}>
                  <Text style={{ color: dec.action === 'grade' ? colors.green : dec.action === 'keep' ? colors.muted : colors.amber, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>
                    RECOMMENDATION: {dec.action.toUpperCase()}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{dec.headline}</Text>
                  {dec.reasons.map((x) => <Text key={x} style={{ color: colors.muted, lineHeight: 20 }}>• {x}</Text>)}
                  {dec.netRaw != null && dec.netGradedExpected != null ? (
                    <Text style={{ color: colors.text, lineHeight: 21 }}>
                      Sell raw: about {formatMoney(dec.netRaw)}. Grade first (expected): about {formatMoney(dec.netGradedExpected)}
                      {dec.netGradedLow != null && dec.netGradedHigh != null ? `, anywhere from ${formatMoney(dec.netGradedLow)} to ${formatMoney(dec.netGradedHigh)} depending on the grade.` : '.'}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <Text style={{ color: colors.muted }}>Estimated grade</Text>
              <Text style={{ color: gradeColor(est.grade), fontSize: 30, fontWeight: '800' }}>PSA {est.grade}</Text>
              {gv.gradedPrice != null ? (
                <>
                  <View>
                    <Text style={{ color: colors.muted }}>Market value at PSA {est.grade}{gv.atRaw ? ' (sells near the raw price)' : ''}</Text>
                    <Text style={{ color: colors.text, fontSize: 38, fontWeight: '800' }}>{formatMoney(gv.gradedPrice)}</Text>
                  </View>
                  <TierPills value={gv.gradedPrice} />
                  <View style={{ flexDirection: 'row', gap: 20, flexWrap: 'wrap' }}>
                    <View>
                      <Text style={{ color: colors.muted, fontSize: 13 }}>Raw (ungraded) value</Text>
                      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{formatMoney(gv.raw)}</Text>
                    </View>
                    <View>
                      <Text style={{ color: colors.muted, fontSize: 13 }}>Graded is worth more by</Text>
                      <Text style={{ color: (gv.uplift ?? 0) > 0 ? colors.green : colors.red, fontSize: 22, fontWeight: '800' }}>
                        {formatSigned(gv.uplift)}{gv.upliftPct != null ? ` (${gv.upliftPct >= 0 ? '+' : ''}${gv.upliftPct.toFixed(0)}%)` : ''}
                      </Text>
                    </View>
                    <View>
                      <Text style={{ color: colors.muted, fontSize: 13 }}>After fees and grading cost</Text>
                      <Text style={{ color: (gv.netGain ?? 0) > 0 ? colors.green : colors.red, fontSize: 22, fontWeight: '800' }}>{formatSigned(gv.netGain)}</Text>
                    </View>
                  </View>
                  <Text style={{ color: (gv.netGain ?? 0) > 0 ? colors.green : colors.red, fontWeight: '800', fontSize: 16 }}>
                    {(gv.netGain ?? 0) > 0 ? `Yes, grading looks worth it if it really gets a PSA ${est.grade}.` : `No, at PSA ${est.grade} grading would not pay off after fees and the grading cost.`}
                  </Text>
                  {gp.raw != null ? (
                    <View style={{ gap: 6 }}>
                      <Text style={{ color: colors.muted, fontWeight: '700' }}>Raw price bands (what to accept if you sell it ungraded)</Text>
                      <TierPills value={gp.raw} />
                    </View>
                  ) : null}
                </>
              ) : (
                <Text style={{ color: colors.muted, lineHeight: 20 }}>
                  {card ? `No sold price is known for PSA ${est.grade} on this card yet. Type one in below, or tap "Fetch graded prices".` : 'Pick the card below to see what this grade is worth.'}
                </Text>
              )}
              {est.blockers10.length ? (
                <View style={{ gap: 4 }}>
                  <Text style={{ color: colors.amber, fontWeight: '800' }}>Why it can't be a PSA 10</Text>
                  {est.blockers10.map((x) => (
                    <Text key={x} style={{ color: colors.muted, lineHeight: 20 }}>• {x}</Text>
                  ))}
                </View>
              ) : (
                <Text style={{ color: colors.green }}>Nothing seen rules out a PSA 10, but photos hide flaws.</Text>
              )}
            </Panel>
          ) : null}

      <Panel style={{ gap: 12 }}>
        <Eyebrow>Is it worth grading?</Eyebrow>
        {card ? (
          <Text style={{ color: colors.text, fontSize: 17 }}>
            {card.name} · {card.set.name} #{card.number}
          </Text>
        ) : (
          <Text style={{ color: colors.muted }}>Pick the card so we can use its prices.</Text>
        )}
        {card && !changing ? (
          <Text style={{ color: colors.gold, fontWeight: '700' }} onPress={() => setChanging(true)}>Not this card? Change it</Text>
        ) : (
          <SearchBox value={search.text} onChangeText={search.setText} placeholder={card ? 'Change card' : 'Search the card'} />
        )}
        {search.results.slice(0, 4).map((c) => (
          <Text
            key={c.id}
            style={{ color: colors.text, paddingVertical: 6 }}
            onPress={() => {
              setCard(c);
              setChanging(false);
              search.setText('');
              setShowResult(false);
            }}
          >
            {c.name} · {c.set.name} #{c.number}
          </Text>
        ))}
        <Btn label={fetching ? 'Looking up…' : 'Fetch graded prices'} icon="cloud-download-outline" disabled={!card || fetching} onPress={lookup} />
        {fetchMsg ? <Text style={{ color: colors.muted, lineHeight: 20 }}>{fetchMsg}</Text> : null}
        <Field label="Raw price" value={prices.raw} onChange={(v) => setPrices({ ...prices, raw: v })} />
        <Field label="PSA 10 price" value={prices.p10} onChange={(v) => setPrices({ ...prices, p10: v })} />
        <Field label="PSA 9 price" value={prices.p9} onChange={(v) => setPrices({ ...prices, p9: v })} />
        <Field label="PSA 8 price" value={prices.p8} onChange={(v) => setPrices({ ...prices, p8: v })} />
        <Field label="PSA 7 price" value={prices.p7} onChange={(v) => setPrices({ ...prices, p7: v })} />
        <Field label="Grading cost" value={cost} onChange={setCost} />
        <Field label="Selling fee %" value={fee} onChange={setFee} />
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
          Grading cost = PSA fee + shipping + insurance. PSA changes its fees by service level, so check psacard.com and edit it. A grade with no price is counted at the raw price.
        </Text>
        <Btn kind="gold" icon="calculator-outline" label="Is it worth grading?" onPress={() => setShowResult(true)} />
      </Panel>

    {result ? (
      <Panel style={{ gap: 10 }} border={result.ok ? verdictColor(result.verdict) : colors.border}>
        {!result.ok ? (
          <Text style={{ color: colors.red, lineHeight: 22 }}>{result.reason}</Text>
        ) : (
          <>
            <Text style={{ color: verdictColor(result.verdict), fontSize: 24, fontWeight: '800' }}>{verdictText[result.verdict]}</Text>
            <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>
              Selling raw nets about {formatMoney(result.rawNet)}. Grading and selling is expected to net about{' '}
              {formatMoney(result.gradedNet)}. Expected difference:{' '}
              <Text style={{ fontFamily: mono, fontWeight: '700' }}>
                {formatSigned(result.gain)}
                {result.gainPct != null ? ` (${result.gainPct >= 0 ? '+' : ''}${result.gainPct.toFixed(0)}%)` : ''}
              </Text>
            </Text>
            {result.rows.map((r) => (
              <View key={r.label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.muted }}>
                  {r.label} · {pct(r.odds)}
                </Text>
                <Text style={{ color: colors.text, fontFamily: mono }}>
                  {formatMoney(r.price)}
                  {r.assumed ? ' (raw)' : ''}
                </Text>
              </View>
            ))}
            {result.breakEven10 != null ? (
              <Text style={{ color: colors.muted, lineHeight: 20 }}>
                Grading breaks even if the chance of a PSA 10 is about {pct(result.breakEven10)} (the photo estimate says {pct(odds!.g10)}).
              </Text>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
              Expected value uses the estimated odds above and recent sale prices. It is a guide, not a guarantee or financial advice.
            </Text>
          </>
        )}
      </Panel>
    ) : null}

          <Panel style={{ gap: 12 }}>
            <NearbySell value={toNum(prices.raw)} />
          </Panel>

          <Panel style={{ gap: 12 }}>
            <Eyebrow>How each part scored</Eyebrow>
            <Text style={{ color: colors.muted, lineHeight: 20 }}>
              PSA grades by the weakest part, so the grade can be no higher than the lowest score here.
            </Text>
            {est.parts.map((p) => (
              <View key={p.key} style={{ gap: 3 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
                    {p.label}
                    {p.limiting ? '  ·  holding it back' : ''}
                  </Text>
                  <Text style={{ color: gradeColor(p.cap), fontSize: 17, fontWeight: '800' }}>PSA {p.cap} or lower</Text>
                </View>
                <Text style={{ color: colors.muted, lineHeight: 20 }}>{p.detail}</Text>
              </View>
            ))}
            {est.centering.frontShare == null ? (
              <Text style={{ color: colors.amber, lineHeight: 20 }}>
                Centering could not be read from the photo, so it is treated as uncertain. Measure it below to firm this up.
              </Text>
            ) : null}
            {est.nextUp.length ? (
              <View style={{ gap: 6, marginTop: 4 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>To reach PSA {Math.min(10, est.asSeen + 1)}:</Text>
                {est.nextUp.map((t) => (
                  <Text key={t} style={{ color: colors.muted, lineHeight: 20 }}>
                    • {t}
                  </Text>
                ))}
              </View>
            ) : null}
            {read.cannotJudge?.length ? (
              <Text style={{ color: colors.muted, lineHeight: 20 }}>Photos cannot show: {read.cannotJudge.join(', ')}. That widens the range above.</Text>
            ) : null}
          </Panel>

          <Panel style={{ gap: 12 }}>
            <Eyebrow>Measure the centering (optional, more exact)</Eyebrow>
            <Text style={{ color: colors.muted, lineHeight: 21 }}>
              A photo is a rough way to judge centering. For a sharper result, measure the printed border on each side with a ruler (millimetres) or in a photo editor. Any unit works if you use the same one for all four sides.
              {aiFront ? ` The photo reading was ${aiFront} on the front.` : ''}
            </Text>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Front</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Num label="Left" value={mf.l} onChange={(v) => setMf({ ...mf, l: v })} />
              <Num label="Right" value={mf.r} onChange={(v) => setMf({ ...mf, r: v })} />
              <Num label="Top" value={mf.t} onChange={(v) => setMf({ ...mf, t: v })} />
              <Num label="Bottom" value={mf.b} onChange={(v) => setMf({ ...mf, b: v })} />
            </View>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Back (optional)</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Num label="Left" value={mb.l} onChange={(v) => setMb({ ...mb, l: v })} />
              <Num label="Right" value={mb.r} onChange={(v) => setMb({ ...mb, r: v })} />
              <Num label="Top" value={mb.t} onChange={(v) => setMb({ ...mb, t: v })} />
              <Num label="Bottom" value={mb.b} onChange={(v) => setMb({ ...mb, b: v })} />
            </View>
            {measuredNow ? (
              <Text style={{ color: colors.green, lineHeight: 20 }}>
                Using your measurements: front {est.centering.front ?? '—'}
                {est.centering.back ? `, back ${est.centering.back}` : ''}. The estimate above has updated.
              </Text>
            ) : null}
          </Panel>

          <Panel style={{ gap: 8 }}>
            <Eyebrow>How this is worked out</Eyebrow>
            <Text style={{ color: colors.muted, lineHeight: 21 }}>
              Centering uses PSA's published limits (about 55/45 front and 75/25 back for a 10, 60/40 to 65/35 for a 9, 70/30 for an 8, and so on). Corners, edges and surface follow PSA's written standards, for example "slightest fraying on one or two corners" is an 8. The weakest part sets the grade, except that strong corners and print can offset marginal centering in the lower half of the scale, as PSA says.
            </Text>
            <Text style={{ color: colors.muted, lineHeight: 21 }}>
              PSA's graders are people and it publishes no formula, so this is an estimate built from its written standards. It has not been checked against real PSA results yet, and photos hide flaws, which is why you get odds and not one number. It is not a PSA decision.
            </Text>
          </Panel>

          <FeedbackBox page="Grade" context={`estimate PSA ${est.grade} (${est.low}-${est.high})`} title="Was this estimate right?" ask="If you already know what PSA gave this card, tell us in the note. It helps make the grader better." />
        </>
      ) : null}

    </Screen>
  );
}
