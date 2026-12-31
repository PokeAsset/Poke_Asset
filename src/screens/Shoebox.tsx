import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import { Btn, Chip, Loading, PageHead, Panel, Screen, SearchBox, notify } from '../ui';
import { copyText, priceSummaryText, shareText } from '../share';
import { buildReceiptHtml, counterOffer } from '../extras';
import { TextInput } from 'react-native';
import { cardTcgplayerUrl, formatMoney, variantList } from '../api';
import { EBAY_DISCLOSURE, ebaySearchUrl } from '../server';
import { track } from '../analytics';
import { OwnedEntry, Condition, Card } from '../types';
import { buildReportHtml, openReport } from '../report';
import { useBox } from '../shoeboxStore';
import {
  BoxItem, CONDITIONS, GRADE_MIN, LOT_MIN, SELL_MIN, VERDICT_LABEL, Rated, Verdict,
  addItem, changeItem, printingHint, rateAll, removeItem, sellQuery, setQty, summarize, toggleKeep,
} from '../shoebox';
import { useCardSearch } from './Home';
import { useBoxHistory } from '../boxhistory';
import { MarketChart } from '../charts';
import { shopOffer } from '../shopMode';

const verdictColor = (v: Verdict) =>
  v === 'grade' ? colors.gold : v === 'sell' ? colors.amber : v === 'keep' ? colors.text : colors.muted;

const open = (url: string) => Linking.openURL(url).catch(() => {});

export default function Shoebox() {
  const nav = useNavigation<any>();
  const [items, update] = useBox();
  const search = useCardSearch();
  const [cond, setCond] = useState<Condition>('Near Mint');
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [filter, setFilter] = useState<'all' | Verdict>('all');

  useEffect(() => {
    track('shoebox_open', 'Shoebox');
  }, []);

  const rated = useMemo(() => rateAll(items), [items]);
  const sum = useMemo(() => summarize(rated), [rated]);
  const boxHist = useBoxHistory(sum.value);
  const keepAfterFees = useMemo(() => rated.reduce((n, r) => n + (r.net == null ? 0 : r.net * r.item.qty), 0), [rated]);
  const shown = filter === 'all' ? rated : rated.filter((r) => r.verdict === filter);
  const inBox = (card: Card) => items.filter((x) => x.card.id === card.id).reduce((n, x) => n + x.qty, 0);

  const add = (card: Card) => {
    update((prev) => addItem(prev, card, cond));
    track('shoebox_add', 'Shoebox');
  };

  const saveReport = () => {
    const owned: OwnedEntry[] = items.map((x) => ({
      key: x.id, card: x.card, qty: x.qty, cost: 0, graded: false, condition: x.condition, variant: x.variant,
    }));
    const ok = openReport(buildReportHtml({ owned, sealed: [] }));
    if (!ok) notify('Could not open the report', 'Try again in a browser on a computer or phone.');
  };

  const shareBox = async () => {
    const out = await shareText('My Pokémon card prices', priceSummaryText(rated));
    if (out === 'copied') notify('Copied', 'Your price summary is copied. Paste it into a message.');
    else if (out === 'failed') notify('Could not share', 'Try again in your browser.');
  };

  const saveReceipt = () => {
    const html = buildReceiptHtml(rated.map((r) => ({ name: r.item.card.name, set: r.item.card.set.name, number: r.item.card.number, condition: r.item.condition, qty: r.item.qty, unit: r.unit })));
    if (!openReport(html)) notify('Could not open the receipt', 'Try again in a browser on a computer or phone.');
  };
  const [boxOffer, setBoxOffer] = useState('');
  const offerNum = Number(boxOffer.replace(/[^0-9.]/g, ''));
  const boxCounter = boxOffer.trim() && isFinite(offerNum) ? counterOffer(sum.value, offerNum, 'my box of cards') : null;

  const [shopOn, setShopOn] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [shopText, setShopText] = useState('');
  const pickedRows = rated.filter((r) => picked[r.item.id] && r.total != null);
  const shopNum = Number(shopText.replace(/[^0-9.]/g, ''));
  const shopRead = shopText.trim() && pickedRows.length ? shopOffer(pickedRows.map((r) => ({ name: r.item.card.name, total: r.total as number })), shopNum) : null;
  const kindColor = shopRead ? (shopRead.kind === 'good' ? colors.green : shopRead.kind === 'fair' ? colors.gold : colors.amber) : colors.muted;

  const V = sum.byVerdict;

  return (
    <Screen>
      <PageHead
        eyebrow="Shoebox mode"
        title="What's in your box?"
        text="Add the cards you found. You'll see what each is worth, which are worth selling, which might be worth grading, and which are just bulk."
      />

      <Panel style={{ gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>1. Add your cards</Text>
        <SearchBox large value={search.text} onChangeText={search.setText} placeholder="Card name, set, or the number on the card" />
        <Text style={{ color: colors.muted }}>The number is at the bottom of the card, like 025/165.</Text>
        <Text style={{ color: colors.muted, fontWeight: '700' }}>Condition of the cards you add next:</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONDITIONS.map((c) => (
            <Chip key={c} label={c} active={cond === c} onPress={() => setCond(c)} />
          ))}
        </View>
        {search.text.trim() ? (
          <View style={{ gap: 6 }}>
            {search.busy ? <Loading /> : null}
            {search.error ? <Text style={{ color: colors.red }}>{search.error}</Text> : null}
            {!search.busy && !search.error && search.results.length === 0 ? (
              <Text style={{ color: colors.muted }}>No cards match that. Try the card name alone.</Text>
            ) : null}
            {search.results.slice(0, 12).map((c) => {
              const n = inBox(c);
              return (
                <Pressable
                  key={c.id}
                  onPress={() => add(c)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}
                >
                  <Image source={{ uri: c.images.small }} style={{ width: 44, height: 62, borderRadius: 4 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }} numberOfLines={1}>{c.name}</Text>
                    <Text style={{ color: colors.muted }} numberOfLines={1}>{c.set.name} · #{c.number}</Text>
                  </View>
                  <Text style={{ color: colors.gold, fontWeight: '800' }}>{n ? `In box ×${n}  +` : 'Add +'}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Panel>

      {items.length > 0 ? (
        <>
          <Panel border={shopOn ? colors.gold : undefined} style={{ gap: 12 }}>
            <Pressable onPress={() => setShopOn(!shopOn)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>At the card shop?</Text>
                <Text style={{ color: colors.muted }}>Pick the cards they want, type their offer, and see if it is fair.</Text>
              </View>
              <Text style={{ color: colors.gold, fontWeight: '800' }}>{shopOn ? 'Close ▲' : 'Open ▼'}</Text>
            </Pressable>
            {shopOn ? (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.muted, fontWeight: '700' }}>1. Tap the cards they are offering on</Text>
                  <Chip label={pickedRows.length === rated.length ? 'Clear' : 'Select all'} onPress={() => setPicked(pickedRows.length === rated.length ? {} : Object.fromEntries(rated.map((r) => [r.item.id, true])))} />
                </View>
                {rated.map((r) => {
                  const on = !!picked[r.item.id];
                  return (
                    <Pressable key={r.item.id} onPress={() => setPicked({ ...picked, [r.item.id]: !on })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: on ? colors.gold : colors.border }}>
                      <Text style={{ color: on ? colors.gold : colors.muted, fontSize: 18, fontWeight: '800' }}>{on ? '✓' : '○'}</Text>
                      <Image source={{ uri: r.item.card.images.small }} style={{ width: 30, height: 42, borderRadius: 3 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{r.item.card.name}{r.item.qty > 1 ? ` ×${r.item.qty}` : ''}</Text>
                        <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>{r.item.card.set.name} · {r.item.condition}</Text>
                      </View>
                      <Text style={{ color: colors.text, fontWeight: '800' }}>{r.total == null ? '—' : formatMoney(r.total)}</Text>
                    </Pressable>
                  );
                })}
                <Text style={{ color: colors.muted, fontWeight: '700' }}>2. Their single cash offer for the cards you picked</Text>
                <TextInput
                  value={shopText}
                  onChangeText={setShopText}
                  keyboardType="decimal-pad"
                  placeholder="Offer in dollars, like 48"
                  placeholderTextColor={colors.muted}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 18 }}
                />
                {!pickedRows.length ? <Text style={{ color: colors.muted, fontSize: 13 }}>Pick at least one card above.</Text> : null}
                {shopRead ? (
                  <View style={{ gap: 8, borderWidth: 1, borderColor: kindColor, borderRadius: 14, padding: 12 }}>
                    <Text style={{ color: kindColor, fontSize: 22, fontWeight: '800' }}>{shopRead.pct}% of market value</Text>
                    <Text style={{ color: colors.text }}>{shopRead.headline}</Text>
                    <Text style={{ color: colors.text }}>{shopRead.advice}</Text>
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>{shopRead.accept ? 'Reply to accept' : `Say this (asks for ${formatMoney(shopRead.ask)})`}</Text>
                    <Text selectable style={{ color: colors.text }}>{shopRead.reply}</Text>
                    <Btn kind="gold" icon="copy-outline" label="Copy what to say" onPress={async () => notify((await copyText(shopRead.reply)) ? 'Copied' : 'Could not copy', 'Paste it into a message, or read it out.')} />
                    <Text style={{ color: colors.muted, fontSize: 12 }}>Shops pay different rates. 50% to 65% of market in cash is typical. Prices are estimates from TCGplayer.</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </Panel>

          <Panel border={colors.gold} style={{ gap: 8 }}>
            <Text style={{ color: colors.gold, letterSpacing: 3, fontWeight: '700', fontSize: 13 }}>YOUR BOX IS WORTH ABOUT</Text>
            {boxHist.length >= 2 ? <MarketChart series={[{ label: 'My box', points: boxHist }]} note="One reading is saved each day you open your box, on this device only." /> : <Text style={{ color: colors.muted, fontSize: 12 }}>Come back another day and your box's value line will appear here.</Text>}
            <View style={{ flexDirection: 'row', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <View>
                <Text style={{ color: colors.muted, fontSize: 13 }}>Total value</Text>
                <Text style={{ color: colors.text, fontSize: 40, fontWeight: '800' }}>{formatMoney(sum.value)}</Text>
              </View>
              <View>
                <Text style={{ color: colors.muted, fontSize: 13 }}>If each card is sold alone on eBay, you keep about</Text>
                <Text style={{ color: colors.green, fontSize: 28, fontWeight: '800' }}>{formatMoney(Math.round(keepAfterFees * 100) / 100)}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>after eBay fees, before shipping</Text>
              </View>
            </View>
            <Text style={{ color: colors.muted }}>
              {sum.cards} card{sum.cards === 1 ? '' : 's'}{sum.unpriced ? ` · ${sum.unpriced} with no price yet` : ''}
            </Text>
            <View style={{ gap: 4, marginTop: 6 }}>
              <Text style={{ color: colors.text }}>Worth a grading check: {V.grade.count} card{V.grade.count === 1 ? '' : 's'} ({formatMoney(V.grade.value)})</Text>
              <Text style={{ color: colors.text }}>Worth selling on their own: {V.sell.count} ({formatMoney(V.sell.value)})</Text>
              <Text style={{ color: colors.text }}>Best sold in lots: {V.lot.count} ({formatMoney(V.lot.value)})</Text>
              <Text style={{ color: colors.text }}>Bulk: {V.bulk.count} ({formatMoney(V.bulk.value)})</Text>
              {V.keep.count ? <Text style={{ color: colors.text }}>Keeping: {V.keep.count} ({formatMoney(V.keep.value)})</Text> : null}
            </View>
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 6 }}>
              Estimates, not offers. Values start from TCGplayer's Near Mint market prices and are lowered for condition by a rule of thumb. Real sale prices vary.
            </Text>
          </Panel>

          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>2. Your cards, most valuable first</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label={`All (${rated.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip label="Sell alone" active={filter === 'sell'} onPress={() => setFilter('sell')} />
            <Chip label="Consider grading" active={filter === 'grade'} onPress={() => setFilter('grade')} />
            <Chip label="Lots" active={filter === 'lot'} onPress={() => setFilter('lot')} />
            <Chip label="Bulk" active={filter === 'bulk'} onPress={() => setFilter('bulk')} />
          </View>
          {shown.length === 0 ? <Text style={{ color: colors.muted }}>No cards in this group.</Text> : null}
          {shown.map((r) => (
            <Row
              key={r.item.id}
              r={r}
              isOpen={openId === r.item.id}
              onToggle={() => setOpenId(openId === r.item.id ? null : r.item.id)}
              update={update}
              onGrade={() => nav.navigate('Grade')}
              onSell={() => nav.navigate('Tabs', { screen: 'Sell' })}
            />
          ))}

          <Panel style={{ gap: 10 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>3. Next steps</Text>
            <Text style={{ color: colors.muted }}>
              Rules of thumb used above: a card is a grading check if it is Mint or Near Mint and worth ${GRADE_MIN}+ raw, worth selling alone from ${SELL_MIN}, a lot card from ${LOT_MIN}, and bulk below that. They are guesses, not facts.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Btn icon="document-text-outline" label="Proof-of-value receipt" onPress={saveReceipt} />
              <Btn icon="share-outline" label="Share my prices" onPress={shareBox} />
              <Btn icon="print-outline" label="Print a value report" onPress={saveReport} />
              <Btn icon="location-outline" label="Where to sell" onPress={() => nav.navigate('Tabs', { screen: 'Sell' })} />
              <Btn icon="pricetag-outline" label="Check an offer" onPress={() => nav.navigate('Tabs', { screen: 'Check' })} />
              {confirmClear ? (
                <Btn
                  icon="trash-outline"
                  label="Tap again to empty the box"
                  onPress={() => {
                    update(() => []);
                    setConfirmClear(false);
                  }}
                />
              ) : (
                <Btn icon="trash-outline" label="Start over" onPress={() => setConfirmClear(true)} />
              )}
            </View>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{EBAY_DISCLOSURE}</Text>
          </Panel>

          <Panel style={{ gap: 10 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Someone offered a price for the whole box?</Text>
            <TextInput
              value={boxOffer}
              onChangeText={setBoxOffer}
              keyboardType="decimal-pad"
              placeholder="Their offer in dollars"
              placeholderTextColor={colors.muted}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, color: colors.text, fontSize: 18 }}
            />
            {boxCounter ? (
              <>
                <Text style={{ color: colors.muted, fontWeight: '700' }}>{boxCounter.accept ? 'Reply to accept' : `Counter-offer reply (asks for ${formatMoney(boxCounter.suggested)})`}</Text>
                <Text selectable style={{ color: colors.text }}>{boxCounter.text}</Text>
                <Btn
                  kind="gold"
                  label="Copy reply"
                  onPress={async () => notify((await copyText(boxCounter.text)) ? 'Copied' : 'Could not copy', 'Paste it into your message.')}
                />
              </>
            ) : (
              <Text style={{ color: colors.muted, fontSize: 13 }}>Type their offer and we write a polite reply that uses your box's estimated value.</Text>
            )}
          </Panel>
        </>
      ) : (
        <Panel style={{ gap: 6 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>Your box is empty</Text>
          <Text style={{ color: colors.muted }}>Search for a card above and tap it to add it. Add it again for each copy. Your box is saved on this device.</Text>
        </Panel>
      )}
    </Screen>
  );
}

function Row({
  r, isOpen, onToggle, update, onGrade, onSell,
}: {
  r: Rated;
  isOpen: boolean;
  onToggle: () => void;
  update: (fn: (prev: BoxItem[]) => BoxItem[]) => void;
  onGrade: () => void;
  onSell: () => void;
}) {
  const { item, unit, total, net, verdict, why } = r;
  const c = item.card;
  const printings = variantList(c).filter((v) => v.market != null);
  const hint = printingHint(item);
  return (
    <Panel style={{ gap: 10 }}>
      <Pressable onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Image source={{ uri: c.images.small }} style={{ width: 52, height: 72, borderRadius: 5 }} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 17 }} numberOfLines={1}>{c.name}</Text>
          <Text style={{ color: colors.muted }} numberOfLines={1}>{c.set.name} · #{c.number} · {item.condition}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={{ color: verdictColor(verdict), borderColor: verdictColor(verdict), borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, fontWeight: '700', fontSize: 13 }}>
              {VERDICT_LABEL[verdict]}
            </Text>
            {item.qty > 1 ? <Text style={{ color: colors.muted }}>×{item.qty}</Text> : null}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{total == null ? '—' : formatMoney(total)}</Text>
          {item.qty > 1 && unit != null ? <Text style={{ color: colors.muted, fontSize: 12 }}>{formatMoney(unit)} each</Text> : null}
        </View>
      </Pressable>

      {isOpen ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text }}>{why}</Text>
          {net != null && unit != null && verdict !== 'noprice' ? (
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              Sold alone on eBay you would keep about {formatMoney(net)} per copy after fees (before shipping).
            </Text>
          ) : null}
          {hint ? <Text style={{ color: colors.amber, fontSize: 13 }}>{hint}</Text> : null}

          <Text style={{ color: colors.muted, fontWeight: '700' }}>Condition</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CONDITIONS.map((k) => (
              <Chip key={k} label={k} active={item.condition === k} onPress={() => update((p) => changeItem(p, item.id, { condition: k }))} />
            ))}
          </View>
          {printings.length > 1 ? (
            <>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Printing</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {printings.map((v) => (
                  <Chip
                    key={v.key}
                    label={`${v.label} · ${formatMoney(v.market)}`}
                    active={item.variant === v.key}
                    onPress={() => update((p) => changeItem(p, item.id, { variant: v.key }))}
                  />
                ))}
              </View>
            </>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip label="−" onPress={() => update((p) => setQty(p, item.id, item.qty - 1))} />
            <Text style={{ color: colors.text, fontWeight: '800', minWidth: 28, textAlign: 'center' }}>{item.qty}</Text>
            <Chip label="+" onPress={() => update((p) => setQty(p, item.id, item.qty + 1))} />
            <Chip label={item.keep ? 'Keeping it' : 'Keep this one'} active={!!item.keep} onPress={() => update((p) => toggleKeep(p, item.id))} />
            <Chip label="Remove" onPress={() => update((p) => removeItem(p, item.id))} />
          </View>

          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn icon="pricetags-outline" label="See eBay listings" onPress={() => open(ebaySearchUrl(sellQuery(c)))} />
            <Btn icon="open-outline" label="TCGplayer page" onPress={() => open(cardTcgplayerUrl(c))} />
            <Btn icon="cash-outline" label="Start selling on eBay" onPress={() => open('https://www.ebay.com/sl/sell')} />
            <Btn icon="location-outline" label="Where to sell" onPress={onSell} />
            {verdict === 'grade' ? <Btn icon="speedometer-outline" label="Estimate its grade" onPress={onGrade} /> : null}
          </View>
        </View>
      ) : null}
    </Panel>
  );
}
