// Home page visuals: scroll-reveal, gold hover glow, and the hero "binder sleeve" storytelling picture.
// The cards in the picture are generic drawings (no real card art), and every number in it is a labeled example.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleProp, Text, View, ViewStyle } from 'react-native';
import { colors, radius } from './theme';
import { Card } from './types';
import { formatMoney, marketPrice } from './api';
import { rate } from './shoebox';

const web = Platform.OS === 'web';
const reduced = () => {
  try {
    return web && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
const driver = !web; // the native driver is not available on the web

/** Fades and slides its children in the first time they scroll into view. Shows at once if animations are off or unsupported. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(reduced() ? 1 : 0)).current;
  const ref = useRef<any>(null);
  const done = useRef(reduced());
  useEffect(() => {
    if (done.current) return;
    const play = () => {
      if (done.current) return;
      done.current = true;
      Animated.timing(v, { toValue: 1, duration: 600, delay, easing: Easing.out(Easing.cubic), useNativeDriver: driver }).start();
    };
    const node = ref.current;
    if (web && typeof IntersectionObserver !== 'undefined' && node && typeof node.nodeType === 'number') {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            play();
            io.disconnect();
          }
        },
        { threshold: 0.15 },
      );
      io.observe(node);
      const safety = setTimeout(play, 4000); // never leave content hidden
      return () => {
        io.disconnect();
        clearTimeout(safety);
      };
    }
    play();
  }, []);
  return (
    <Animated.View
      ref={ref}
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

const glowWeb: any = web ? { transitionProperty: 'box-shadow, border-color, transform', transitionDuration: '220ms', transitionTimingFunction: 'ease-out' } : {};

/** A pressable card that gets a soft gold glow on hover (and while pressed on a phone). */
export function GlowPressable({ onPress, style, children }: { onPress?: () => void; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  const glow: any = on
    ? { borderColor: colors.gold, ...(web ? { boxShadow: '0 0 0 1px rgba(223,183,101,0.35), 0 8px 28px rgba(223,183,101,0.25)', transform: [{ translateY: -2 }] } : {}) }
    : null;
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setOn(true)}
      onHoverOut={() => setOn(false)}
      onPressIn={() => setOn(true)}
      onPressOut={() => setOn(false)}
      style={[style, glowWeb, glow]}
    >
      {children}
    </Pressable>
  );
}

/** Looping 0..1 value for gentle motion. Stays still when animations are reduced. */
function useLoop(ms: number, offset = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced()) return;
    const t = setTimeout(() => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: driver }),
          Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: driver }),
        ]),
      ).start();
    }, offset);
    return () => {
      clearTimeout(t);
      v.stopAnimation();
    };
  }, []);
  return v;
}

type Sample = { tint: string; accent: string; holo: string; condition: string; payout: string };
const SAMPLES: Sample[] = [
  { tint: '#7a4a1e', accent: '#f0b24a', holo: 'Holo Detected', condition: 'Lightly Played', payout: 'Net Payout: $185 after fees' },
  { tint: '#2d5a7a', accent: '#7fc4e8', holo: '1st Edition Stamp', condition: 'Near Mint', payout: 'Net Payout: $96 after fees' },
  { tint: '#5a2d6a', accent: '#c98ae0', holo: 'Reverse Holo', condition: 'Played', payout: 'Net Payout: $41 after fees' },
  { tint: '#2f6a43', accent: '#7ee0a0', holo: 'Holo Detected', condition: 'Near Mint', payout: 'Net Payout: $62 after fees' },
  { tint: '#7a2d3a', accent: '#f08a9a', holo: 'Shadowless Style', condition: 'Lightly Played', payout: 'Net Payout: $128 after fees' },
  { tint: '#5a5a2d', accent: '#e0e07e', holo: 'Holo Detected', condition: 'Played', payout: 'Net Payout: $34 after fees' },
];

/** A generic drawn card (no real card art): colored frame, art window, title bar, foil shine. */
function MiniCard({ s, active, onPress, w }: { s: Sample; active: boolean; onPress: () => void; w: number }) {
  return (
    <GlowPressable onPress={onPress} style={{ width: w, height: w * 1.4, borderRadius: 8, borderWidth: active ? 2 : 1, borderColor: active ? colors.gold : colors.border, backgroundColor: s.tint, padding: 5, gap: 4, overflow: 'hidden' }}>
      <View style={{ height: 6, width: '60%', borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.7)' }} />
      <View style={{ flex: 1, borderRadius: 5, backgroundColor: s.accent, opacity: 0.85, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: w * 0.34, height: w * 0.34, borderRadius: w * 0.17, backgroundColor: 'rgba(255,255,255,0.45)' }} />
      </View>
      <View style={{ height: 4, width: '85%', borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.5)' }} />
      <View style={{ height: 4, width: '55%', borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' }} />
    </GlowPressable>
  );
}

const RANKED = [
  ['1', 'Holo Rare', '$185'],
  ['2', '1st Ed. Rare', '$96'],
  ['3', 'Rare', '$41'],
];

/** Hero picture: vintage-style cards in a binder sleeve, an animated gold scan line, floating callout pills, and a Top Hits preview. */
const hasHolo = (c: Card) => Object.keys(c.tcgplayer?.prices ?? {}).some((k) => /holo/i.test(k));
const hasFirst = (c: Card) => Object.keys(c.tcgplayer?.prices ?? {}).some((k) => /1stEdition/i.test(k));

/** Callout text for a real catalog card, from its real catalog price (shown as an example scan). */
function realSample(c: Card): Sample & { real: true } {
  const r = rate({ id: c.id, card: c, qty: 1, condition: 'Lightly Played' });
  return {
    real: true,
    tint: '#1a1608',
    accent: colors.gold,
    holo: hasFirst(c) ? '1st Edition Stamp' : hasHolo(c) ? 'Holo Detected' : 'Non-Holo',
    condition: 'Lightly Played',
    payout: r.net != null ? `Net Payout: $${Math.round(r.net)} after fees` : 'No price yet',
  };
}

/** Real card picture from the catalog, in a sleeve pocket. */
function RealCard({ card, active, onPress, w }: { card: Card; active: boolean; onPress: () => void; w: number }) {
  return (
    <GlowPressable onPress={onPress} style={{ width: w, height: w * 1.4, borderRadius: 8, borderWidth: active ? 2 : 1, borderColor: active ? colors.gold : colors.border, backgroundColor: colors.tintSlot, overflow: 'hidden' }}>
      <Image source={{ uri: card.images.small }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
    </GlowPressable>
  );
}

export function HeroVisual({ cards }: { cards?: Card[] }) {
  const real = (cards ?? []).filter((c) => c.images?.small).slice(0, 6);
  const useReal = real.length >= 3;
  const [sel, setSel] = useState(0);
  const scan = useLoop(2200);
  const float1 = useLoop(2600);
  const float2 = useLoop(3000, 400);
  const float3 = useLoop(3400, 800);
  const [h, setH] = useState(250);
  const s: Sample = useReal ? realSample(real[Math.min(sel, real.length - 1)]) : SAMPLES[sel];
  const ranked = useReal
    ? real
        .map((c) => ({ c, v: marketPrice(c) }))
        .filter((x) => x.v != null)
        .sort((a, b) => (b.v as number) - (a.v as number))
        .slice(0, 3)
        .map((x, i) => [String(i + 1), x.c.name, formatMoney(x.v)])
    : RANKED;
  const bob = (v: Animated.Value, amt: number) => ({ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, amt] }) }] });
  const pill = (text: string, color: string) => (
    <View style={{ borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(12,10,4,0.92)', borderWidth: 1, borderColor: color }}>
      <Text style={{ color, fontWeight: '800', fontSize: 12 }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12, width: '100%', maxWidth: 380, alignSelf: 'center' }}>
      <View
        onLayout={(e) => setH(e.nativeEvent.layout.height)}
        style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.tintGoldBorder, backgroundColor: colors.tintGold, padding: 14, overflow: 'visible' }}
      >
        <Text style={{ color: colors.amber, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginBottom: 8 }}>EXAMPLE SCAN RESULT: TAP A CARD</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', paddingTop: 12, paddingBottom: 22 }}>
          {useReal
            ? real.map((c, i) => <RealCard key={c.id} card={c} active={i === sel} onPress={() => setSel(i)} w={92} />)
            : SAMPLES.map((c, i) => <MiniCard key={i} s={c} active={i === sel} onPress={() => setSel(i)} w={92} />)}
        </View>
        {/* gold scan line sweeping over the sleeve */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 8,
            right: 8,
            top: 30,
            height: 3,
            borderRadius: 2,
            backgroundColor: colors.gold,
            ...(web ? ({ boxShadow: '0 0 14px 4px rgba(223,183,101,0.7)' } as any) : { shadowColor: colors.gold, shadowOpacity: 0.9, shadowRadius: 8 }),
            transform: [{ translateY: scan.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(60, h - 80)] }) }],
          }}
        />
        {/* floating callouts */}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -10, right: -6 }, bob(float1, -6)]}>{pill(s.holo, colors.amber)}</Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: '46%', left: -10 }, bob(float2, 6)]}>{pill(s.condition, colors.green)}</Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: -12, right: 6 }, bob(float3, -5)]}>{pill(s.payout, colors.gold)}</Animated.View>
      </View>

      <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, gap: 8, marginTop: 8 }}>
        <Text style={{ color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: '800' }}>TOP HITS RANKED</Text>
        {ranked.map(([n, name, val]) => (
          <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.tintGold, borderWidth: 1, borderColor: colors.tintGoldBorder, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.amber, fontWeight: '800', fontSize: 12 }}>{n}</Text>
            </View>
            <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{name}</Text>
            <Text style={{ color: colors.green, fontWeight: '800' }}>{val}</Text>
          </View>
        ))}
        <Text style={{ color: colors.muted, fontSize: 11 }}>{useReal ? 'Example scan using catalog prices (Lightly Played, after eBay fees). Your own cards appear after you add them.' : 'Example only. Your real cards and prices appear after you add them.'}</Text>
      </View>
    </View>
  );
}
