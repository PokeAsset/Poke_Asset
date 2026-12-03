import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, themed } from './theme';
import { track } from './analytics';

const KEY = 'pokeasset.installHintDismissed';
const get = (): string | null => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const set = () => {
  try {
    window.localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // ignore
  }
};

/** Web only: asks people to put PokéAsset on their Home Screen. Hidden once installed or dismissed. */
export default function InstallHint() {
  const [mode, setMode] = useState<'none' | 'ios' | 'prompt'>('none');
  const [evt, setEvt] = useState<any>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const standalone = (window.navigator as any).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
    if (standalone || get()) return;
    const ua = window.navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua);
    const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (ios && safari) {
      const t = setTimeout(() => setMode('ios'), 20000);
      return () => clearTimeout(t);
    }
    const onPrompt = (e: any) => {
      e.preventDefault();
      setEvt(e);
      setMode('prompt');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (mode === 'none') return null;
  const close = () => {
    set();
    setMode('none');
  };
  return (
    <View style={h.wrap} pointerEvents="box-none">
      <View style={h.box}>
        <Ionicons name="phone-portrait-outline" size={22} color={colors.amber} />
        <View style={{ flex: 1 }}>
          <Text style={h.title}>Add PokéAsset to your Home Screen</Text>
          <Text style={h.sub}>
            {mode === 'ios' ? 'Tap the Share button in Safari, then “Add to Home Screen”.' : 'Opens full screen like an app and works offline.'}
          </Text>
        </View>
        {mode === 'prompt' ? (
          <Pressable
            style={h.btn}
            onPress={async () => {
              try {
                evt?.prompt?.();
                const c = await evt?.userChoice;
                track('install_prompt', c?.outcome);
              } catch {
                // ignore
              }
              close();
            }}
          >
            <Text style={h.btnText}>Install</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={close} hitSlop={10}>
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  );
}

const h = themed(() =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 0, right: 0, bottom: 84, alignItems: 'center', paddingHorizontal: 12 },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      maxWidth: 560,
      width: '100%',
      backgroundColor: colors.panel,
      borderColor: colors.tintGoldBorder,
      borderWidth: 1,
      borderRadius: radius.lg,
      padding: 14,
    },
    title: { color: colors.text, fontWeight: '700', fontSize: 15 },
    sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
    btn: { backgroundColor: colors.amber, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
    btnText: { color: '#1a1405', fontWeight: '800' },
  }),
);
