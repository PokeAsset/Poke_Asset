import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, Share, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, mono, radius } from '../theme';
import { Btn, Chip, PageHead, Panel, Screen, SearchBox } from '../ui';
import { formatDate, formatMoney, formatSigned, marketPrice } from '../api';
import { CONDITION_FACTORS } from '../valuePrefs';
import { entryValue, todayKey } from '../portfolio';
import { useStore } from '../store';
import { openReport } from '../report';
import {
  BulkLine, PLATFORMS, Platform as Plat, Tag, allocateCost, buildTagsHtml, bulkEval, heldLongest, maxOffer, priceForProfit,
  profitFor, roundTo, saleProfit, salesCsv, salesReport,
} from '../seller';
import { Card, Condition } from '../types';
import { useCardSearch } from './Home';

type Id = 'calc' | 'bulk' | 'tags' | 'sales';
const num = (s: string, d = 0) => (s.trim() !== '' && !isNaN(Number(s)) && Number(s) >= 0 ? Number(s) : d);
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const input = {
  borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10, color: colors.text, fontSize: 15,
} as const;

async function saveFile(name: string, text: string) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } else {
    await Share.share({ message: text, title: name });
  }
}

function Section({ title, sub, icon, open, onToggle, children }: { title: string; sub: string; icon: keyof typeof Ionicons.glyphMap; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <Panel style={{ gap: 12, padding: 0, overflow: 'hidden' }}>
      <Pressable onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <Ionicons name={icon} size={22} color={colors.amber} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{title}</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{sub}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>
      {open ? <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 16 }}>{children}</View> : null}
    </Panel>
  );
}

const Row = ({ k, v, tone, bold }: { k: string; v: string; tone?: string; bold?: boolean }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
    <Text style={{ color: colors.muted, flex: 1 }}>{k}</Text>
    <Text style={{ color: tone ?? colors.text, fontFamily: mono, fontWeight: bold ? '800' : '600' }}>{v}</Text>
  </View>
);

/* ------------------------------------------------------------------ fee & profit calculator */

const SELLER_KEY = 'pokeasset.seller';

function Calculator() {
  const [pid, setPid] = useState('ebay');
  const [comm, setComm] = useState('');
  const [proc, setProc] = useState('');
  const [fixed, setFixed] = useState('');
  const [price, setPrice] = useState('');
  const [shipCharged, setShipCharged] = useState('');
  const [shipCost, setShipCost] = useState('1.50');
  const [supplies, setSupplies] = useState('0.50');
  const [cost, setCost] = useState('');
  const [target, setTarget] = useState('5');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(SELLER_KEY)
      .then((raw) => {
        if (!raw) return;
        const j = JSON.parse(raw);
        if (typeof j.pid === 'string' && PLATFORMS.some((p) => p.id === j.pid)) setPid(j.pid);
        if (typeof j.shipCost === 'string') setShipCost(j.shipCost);
        if (typeof j.supplies === 'string') setSupplies(j.supplies);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(SELLER_KEY, JSON.stringify({ pid, shipCost, supplies })).catch(() => {});
  }, [pid, shipCost, supplies, loaded]);

  const base = PLATFORMS.find((p) => p.id === pid) ?? PLATFORMS[0];
  const plat: Plat = {
    ...base,
    commissionPct: comm.trim() !== '' ? num(comm, base.commissionPct) : base.commissionPct,
    processingPct: proc.trim() !== '' ? num(proc, base.processingPct) : base.processingPct,
    ...(fixed.trim() !== '' ? { fixedLow: num(fixed), fixedHigh: num(fixed) } : {}),
  };
  const rest = { shipCharged: num(shipCharged), shipCost: num(shipCost), supplies: num(supplies), cost: num(cost) };
  const p = num(price);
  const r = p > 0 ? profitFor(plat, { price: p, ...rest }) : null;
  const be = priceForProfit(plat, rest, 0);
  const want = priceForProfit(plat, rest, num(target));

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PLATFORMS.map((x) => (
          <Chip key={x.id} label={x.label} active={pid === x.id} onPress={() => { setPid(x.id); setComm(''); setProc(''); setFixed(''); }} />
        ))}
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{base.note} Fee pages change and your account may differ, so edit the boxes below.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <TextInput value={comm} onChangeText={setComm} keyboardType="decimal-pad" placeholder={`Commission % (${base.commissionPct})`} placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 150 }]} />
        <TextInput value={proc} onChangeText={setProc} keyboardType="decimal-pad" placeholder={`Payment % (${base.processingPct})`} placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 130 }]} />
        <TextInput value={fixed} onChangeText={setFixed} keyboardType="decimal-pad" placeholder={`Per order $ (${base.fixedLow}${base.fixedHigh !== base.fixedLow ? `/${base.fixedHigh}` : ''})`} placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 130 }]} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Sell price ($)" placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 130 }]} />
        <TextInput value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="What you paid ($)" placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 130 }]} />
        <TextInput value={shipCharged} onChangeText={setShipCharged} keyboardType="decimal-pad" placeholder="Shipping buyer pays ($)" placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 150 }]} />
        <TextInput value={shipCost} onChangeText={setShipCost} keyboardType="decimal-pad" placeholder="Your shipping cost ($)" placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 150 }]} />
        <TextInput value={supplies} onChangeText={setSupplies} keyboardType="decimal-pad" placeholder="Supplies ($)" placeholderTextColor={colors.muted} style={[input, { flex: 1, minWidth: 110 }]} />
      </View>
      {r ? (
        <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          <Row k="Commission" v={formatMoney(r.fees.commission)} />
          {r.fees.processing > 0 ? <Row k="Payment fee" v={formatMoney(r.fees.processing)} /> : null}
          {r.fees.fixed > 0 ? <Row k="Per-order fee" v={formatMoney(r.fees.fixed)} /> : null}
          <Row k="Shipping + supplies you pay" v={formatMoney(rest.shipCost + rest.supplies)} />
          <Row k="You keep, after fees and costs" v={formatSigned(r.net)} tone={r.net >= 0 ? colors.green : colors.red} bold />
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {r.onCost != null ? `${r.onCost.toFixed(0)}% on what you paid · ` : ''}{r.onSale != null ? `${r.onSale.toFixed(0)}% of the sale` : ''}
          </Text>
        </View>
      ) : (
        <Text style={{ color: colors.muted }}>Type a sell price to see what you would keep.</Text>
      )}
      <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
        <Row k="Lowest price that breaks even" v={be != null ? formatMoney(be) : '—'} bold />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text style={{ color: colors.muted }}>To keep $</Text>
          <TextInput value={target} onChangeText={setTarget} keyboardType="decimal-pad" style={[input, { width: 90 }]} />
          <Text style={{ color: colors.muted }}>list at</Text>
          <Text style={{ color: colors.text, fontFamily: mono, fontWeight: '800' }}>{want != null ? formatMoney(want) : '—'}</Text>
        </View>
      </View>
    </>
  );
}

/* ------------------------------------------------------------------ buying a collection */

type Line = { id: string; card: Card; qty: number; cond: Condition };
const CONDS: [Condition, string][] = [['Near Mint', 'NM'], ['Lightly Played', 'LP'], ['Moderately Played', 'MP'], ['Heavily Played', 'HP']];

function BulkBuy() {
  const { addOwned } = useStore();
  const s = useCardSearch();
  const [lines, setLines] = useState<Line[]>([]);
  const [extra, setExtra] = useState('');
  const [offerPct, setOfferPct] = useState(60);
  const [custom, setCustom] = useState('');
  const [resell, setResell] = useState('90');
  const [pid, setPid] = useState('ebay');
  const [margin, setMargin] = useState(25);
  const [paid, setPaid] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState('');

  const plat = PLATFORMS.find((p) => p.id === pid) ?? PLATFORMS[0];
  const bl: BulkLine[] = lines.map((l) => ({ market: marketPrice(l.card), qty: l.qty, factor: CONDITION_FACTORS[l.cond] ?? 1 }));
  const usePct = custom.trim() !== '' && !isNaN(Number(custom)) ? Number(custom) : offerPct;
  const ev = bulkEval({ lines: bl, extra: num(extra), offerPct: usePct, resellPct: num(resell, 90), feePct: plat.commissionPct + plat.processingPct });
  const cap = maxOffer(ev.net, margin);
  const paidNum = paid.trim() !== '' && !isNaN(Number(paid)) ? Number(paid) : ev.offer;

  return (
    <>
      <SearchBox value={s.text} onChangeText={s.setText} placeholder="Add a card from the collection you are buying…" />
      {s.results.length > 0 ? (
        <View>
          {s.results.slice(0, 5).map((c) => (
            <Pressable key={c.id} onPress={() => { setLines((l) => [...l, { id: uid(), card: c, qty: 1, cond: 'Near Mint' }]); s.setText(''); setDone(''); setConfirm(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <Image source={{ uri: c.images.small }} style={{ width: 32, height: 45, borderRadius: 4 }} />
              <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{c.name} · {c.set.name} #{c.number}</Text>
              <Text style={{ color: colors.text, fontFamily: mono }}>{marketPrice(c) != null ? formatMoney(marketPrice(c)) : 'No price'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {lines.map((l) => (
        <View key={l.id} style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: colors.text, flex: 1, fontWeight: '700' }} numberOfLines={1}>{l.card.name} <Text style={{ color: colors.muted, fontWeight: '400' }}>#{l.card.number}</Text></Text>
            <Text style={{ color: colors.text, fontFamily: mono }}>{marketPrice(l.card) != null ? formatMoney((marketPrice(l.card) as number) * (CONDITION_FACTORS[l.cond] ?? 1) * l.qty) : 'No price'}</Text>
            <Pressable onPress={() => setLines((x) => x.filter((y) => y.id !== l.id))}><Text style={{ color: colors.muted, paddingHorizontal: 6 }}>✕</Text></Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Btn label="−" onPress={() => setLines((x) => x.map((y) => (y.id === l.id ? { ...y, qty: Math.max(1, y.qty - 1) } : y)))} />
            <Text style={{ color: colors.text, fontWeight: '800', minWidth: 24, textAlign: 'center' }}>{l.qty}</Text>
            <Btn label="+" onPress={() => setLines((x) => x.map((y) => (y.id === l.id ? { ...y, qty: Math.min(99, y.qty + 1) } : y)))} />
            {CONDS.map(([c, short]) => (
              <Chip key={c} label={short} active={l.cond === c} onPress={() => setLines((x) => x.map((y) => (y.id === l.id ? { ...y, cond: c } : y)))} />
            ))}
          </View>
        </View>
      ))}
      <TextInput value={extra} onChangeText={setExtra} keyboardType="decimal-pad" placeholder="Value of bulk or cards you are not listing ($, optional)" placeholderTextColor={colors.muted} style={input} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Text style={{ color: colors.text }}>I offer</Text>
        {[40, 50, 60, 70, 80].map((p) => (
          <Chip key={p} label={`${p}%`} active={custom.trim() === '' && offerPct === p} onPress={() => { setOfferPct(p); setCustom(''); }} />
        ))}
        <TextInput value={custom} onChangeText={setCustom} keyboardType="decimal-pad" placeholder="other" placeholderTextColor={colors.muted} style={[input, { width: 80 }]} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Text style={{ color: colors.text }}>I resell at</Text>
        <TextInput value={resell} onChangeText={setResell} keyboardType="decimal-pad" style={[input, { width: 70 }]} />
        <Text style={{ color: colors.text }}>% of market on</Text>
        {PLATFORMS.filter((p) => p.id !== 'custom').map((p) => (
          <Chip key={p.id} label={p.label} active={pid === p.id} onPress={() => setPid(p.id)} />
        ))}
      </View>
      {lines.length > 0 || num(extra) > 0 ? (
        <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          <Row k="Market value of everything" v={formatMoney(ev.total)} />
          <Row k={`Your offer (${usePct}%)`} v={formatMoney(ev.offer)} bold />
          <Row k="You would keep after reselling" v={formatMoney(ev.net)} />
          <Row k="Profit if it all sells" v={formatSigned(ev.profit)} tone={ev.profit >= 0 ? colors.green : colors.red} bold />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Text style={{ color: colors.muted }}>To make</Text>
            {[15, 25, 40].map((m) => <Chip key={m} label={`${m}%`} active={margin === m} onPress={() => setMargin(m)} />)}
            <Text style={{ color: colors.muted }}>on what you pay, pay at most</Text>
            <Text style={{ color: colors.text, fontFamily: mono, fontWeight: '800' }}>{formatMoney(cap)}</Text>
          </View>
          {ev.unpriced > 0 ? <Text style={{ color: colors.amber, lineHeight: 20 }}>{ev.unpriced} card{ev.unpriced === 1 ? ' has' : 's have'} no price and count as $0. Add their value in the bulk box if you know it.</Text> : null}
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
            Takes the platform's percentage fees only (not the per-order fee, shipping or your time), and assumes everything sells. Market prices are Near Mint; played cards use a rule-of-thumb percentage. Selling all of it takes time, so slow cards cost you more than this shows.
          </Text>
          {lines.length > 0 ? (
            <View style={{ gap: 8, paddingTop: 8 }}>
              <TextInput value={paid} onChangeText={setPaid} keyboardType="decimal-pad" placeholder={`What I paid in total ($), blank = ${formatMoney(ev.offer)}`} placeholderTextColor={colors.muted} style={input} />
              <Btn
                kind="gold"
                icon="download-outline"
                label={confirm ? `Tap again to add ${lines.reduce((n, l) => n + l.qty, 0)} cards` : 'Add these cards to my collection'}
                onPress={() => {
                  if (!confirm) return setConfirm(true);
                  const each = allocateCost(bl, paidNum);
                  lines.forEach((l, i) => addOwned({ card: l.card, qty: l.qty, cost: Math.round(each[i] * 100) / 100, graded: false, condition: l.cond, boughtOn: todayKey() }));
                  setDone(`Added ${lines.length} line${lines.length === 1 ? '' : 's'} to your collection. What you paid is spread over the cards by their value.`);
                  setLines([]);
                  setPaid('');
                  setConfirm(false);
                }}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={{ color: colors.muted, lineHeight: 21 }}>Add the cards someone is selling you to see what the whole lot is worth and what to offer.</Text>
      )}
      {done ? <Text style={{ color: colors.green, lineHeight: 20 }}>{done}</Text> : null}
    </>
  );
}

/* ------------------------------------------------------------------ price tags */

function PriceTags() {
  const { owned } = useStore();
  const folders = useMemo(() => Array.from(new Set(owned.flatMap((e) => e.tags ?? []))).sort((a, b) => a.localeCompare(b)), [owned]);
  const [folder, setFolder] = useState('All cards');
  const [markup, setMarkup] = useState(100);
  const [step, setStep] = useState(0.25);
  const active = folders.includes(folder) ? folder : 'All cards';

  const { tags, skipped } = useMemo(() => {
    const list = owned.filter((e) => active === 'All cards' || (e.tags ?? []).includes(active));
    const out: Tag[] = [];
    let skipped = 0;
    [...list]
      .sort((a, b) => a.card.set.name.localeCompare(b.card.set.name) || a.card.name.localeCompare(b.card.name))
      .forEach((e) => {
        const v = entryValue(e).perCopy;
        if (v == null) return void (skipped += 1);
        out.push({
          name: e.card.name,
          sub: `${e.card.set.name} · #${e.card.number}`,
          cond: e.graded ? `${e.company ?? ''} ${e.grade ?? ''}`.trim() : e.condition ?? 'Raw',
          price: Math.max(0.25, roundTo((v * markup) / 100, step)),
          qty: e.qty,
        });
      });
    return { tags: out.slice(0, 300), skipped };
  }, [owned, active, markup, step]);

  return (
    <>
      <Text style={{ color: colors.muted, lineHeight: 21 }}>A printable sheet of price tags with cut lines, three across. Prices start from each card's value (your own value if you set one).</Text>
      {folders.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {['All cards', ...folders].map((f) => <Chip key={f} label={f} active={active === f} onPress={() => setFolder(f)} />)}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Text style={{ color: colors.text }}>Price at</Text>
        {[90, 100, 110, 120].map((m) => <Chip key={m} label={`${m}%`} active={markup === m} onPress={() => setMarkup(m)} />)}
        <Text style={{ color: colors.text }}>of value, rounded to</Text>
        {[[0.25, '25¢'], [0.5, '50¢'], [1, '$1']].map(([v, l]) => <Chip key={String(l)} label={String(l)} active={step === v} onPress={() => setStep(v as number)} />)}
      </View>
      <Text style={{ color: colors.text }}>{tags.length} tag{tags.length === 1 ? '' : 's'} ready{skipped ? ` · ${skipped} skipped (no price)` : ''}{tags.length === 300 ? ' · first 300' : ''}</Text>
      {tags.slice(0, 3).map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 6, padding: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{t.name}</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{t.sub} · {t.cond}</Text>
          </View>
          <Text style={{ color: colors.text, fontFamily: mono, fontWeight: '800', fontSize: 18 }}>{formatMoney(t.price)}</Text>
        </View>
      ))}
      <Btn kind="gold" icon="print-outline" label="Make tag sheet (print or PDF)" disabled={tags.length === 0} onPress={() => openReport(buildTagsHtml(tags))} />
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>Opens a print page: choose “Save as PDF” or print on sticky label paper. If nothing opens, allow pop-ups for this site.</Text>
    </>
  );
}

/* ------------------------------------------------------------------ sales report */

function SalesReport() {
  const { sales, owned } = useStore();
  const rep = useMemo(() => salesReport(sales), [sales]);
  const held = useMemo(() => heldLongest(owned), [owned]);
  const tone = (n: number) => (n >= 0 ? colors.green : colors.red);
  return (
    <>
      {sales.length === 0 ? (
        <Text style={{ color: colors.muted, lineHeight: 21 }}>
          No sales recorded yet. In My cards, tap a card, then Edit, and use “Record a sale”. Add the fees and shipping there so profit is accurate.
        </Text>
      ) : (
        <>
          <Row k={`Sold (${rep.count} item${rep.count === 1 ? '' : 's'})`} v={formatMoney(rep.revenue)} />
          <Row k="What you paid for them" v={formatMoney(rep.cost)} />
          <Row k="Fees and shipping you entered" v={formatMoney(rep.fees)} />
          <Row k="Profit" v={formatSigned(rep.profit)} tone={tone(rep.profit)} bold />
          <Text style={{ color: colors.muted, fontSize: 12, letterSpacing: 2, fontWeight: '700', marginTop: 6 }}>BY MONTH</Text>
          {rep.months.slice(0, 12).map((m) => (
            <Row key={m.month} k={`${m.month} · ${m.count} sold · ${formatMoney(m.revenue)}`} v={formatSigned(m.profit)} tone={tone(m.profit)} />
          ))}
          <Text style={{ color: colors.muted, fontSize: 12, letterSpacing: 2, fontWeight: '700', marginTop: 6 }}>BEST SALES</Text>
          {rep.best.map((x) => <Row key={x.key} k={`${x.date} · ${x.qty} × ${x.name}`} v={formatSigned(saleProfit(x))} tone={tone(saleProfit(x))} />)}
          <Btn icon="download-outline" label="Download for my accountant (CSV)" onPress={() => saveFile('pokeasset-sales.csv', salesCsv(sales)).catch(() => {})} />
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>This is a record of what you entered, not tax advice. Ask an accountant how your sales should be reported.</Text>
        </>
      )}
      <Text style={{ color: colors.muted, fontSize: 12, letterSpacing: 2, fontWeight: '700', marginTop: 6 }}>HELD THE LONGEST</Text>
      {held.length === 0 ? (
        <Text style={{ color: colors.muted, lineHeight: 21 }}>Nothing found. Cards bought over 90 days ago with a “date bought” show here, so you can mark down slow stock.</Text>
      ) : (
        held.map(({ e, days }) => (
          <Row key={e.key} k={`${e.card.name} · bought ${formatDate(e.boughtOn)} (${days} days)`} v={entryValue(e).perCopy != null ? formatMoney((entryValue(e).perCopy as number) * e.qty) : '—'} />
        ))
      )}
    </>
  );
}

/* ------------------------------------------------------------------ the page */

export default function Seller() {
  const [open, setOpen] = useState<Id>('calc');
  const toggle = (id: Id) => setOpen((o) => (o === id ? ('' as Id) : id));
  return (
    <Screen>
      <PageHead eyebrow="For sellers" title="Seller tools" text="Everything for selling in one place. Tap a heading to open it." />
      <Section title="Fee & profit calculator" sub="What you keep after fees, and the lowest price to list at" icon="calculator-outline" open={open === 'calc'} onToggle={() => toggle('calc')}>
        <Calculator />
      </Section>
      <Section title="Buying a collection" sub="Value a lot, see your offer and your profit" icon="albums-outline" open={open === 'bulk'} onToggle={() => toggle('bulk')}>
        <BulkBuy />
      </Section>
      <Section title="Price tags" sub="Print tags for your table or binders" icon="pricetag-outline" open={open === 'tags'} onToggle={() => toggle('tags')}>
        <PriceTags />
      </Section>
      <Section title="Sales report" sub="Profit by month, best sales, slow stock, CSV" icon="bar-chart-outline" open={open === 'sales'} onToggle={() => toggle('sales')}>
        <SalesReport />
      </Section>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        Fee numbers come from each marketplace's fee page (read December 2026) and change often. Everything here is an estimate to help you decide, not an accounting or tax record.
      </Text>
    </Screen>
  );
}
