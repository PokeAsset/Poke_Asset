import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, themed } from '../theme';
import { Btn, Body, Chip, PageHead, Panel, Screen } from '../ui';
import { sendFeedback } from '../server';

const KINDS: [string, string][] = [['bug', '🐞 Something is broken'], ['idea', '💡 Idea'], ['praise', '👍 I like it'], ['other', 'Other']];

export default function Feedback({ route, navigation }: any) {
  const [kind, setKind] = useState(route?.params?.kind ?? 'idea');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await sendFeedback(kind, message, contact, route?.params?.from);
      setDone(true);
      setMessage('');
    } catch (e: any) {
      setError(e?.message ?? 'Could not send. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <PageHead eyebrow="Help us improve" title="Send feedback" text="Tell me what is broken, what is missing, or what you love. I read every message." />
      {done ? (
        <Panel border={colors.green} style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="checkmark-circle" size={56} color={colors.green} />
          <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>Message sent</Text>
          <Text style={{ color: colors.muted, fontSize: 16, textAlign: 'center' }}>Thank you. Your feedback went straight to me.</Text>
          <View style={{ gap: 10, alignSelf: 'stretch', marginTop: 8 }}>
            <Btn kind="gold" label="Send another" onPress={() => setDone(false)} />
            <Btn label="Back to the app" onPress={() => (navigation?.canGoBack?.() ? navigation.goBack() : navigation?.navigate?.('Tabs'))} />
          </View>
        </Panel>
      ) : null}
      {!done ? (
      <Panel border={colors.gold} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map(([k, l]) => (
            <Chip key={k} label={l} active={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        <TextInput style={s.box} value={message} onChangeText={(t) => { setMessage(t); setDone(false); }} multiline maxLength={2000} placeholder="What happened, or what would you like to see?" placeholderTextColor={colors.muted} />
        <TextInput style={s.line} value={contact} onChangeText={setContact} maxLength={200} autoCapitalize="none" placeholder="Email (optional, only if you want a reply)" placeholderTextColor={colors.muted} />
        <Btn kind="gold" icon="send-outline" label={busy ? 'Sending…' : 'Send'} disabled={busy || message.trim().length < 3} onPress={send} />
        {error ? <Text style={{ color: colors.red }}>{error}</Text> : null}
      </Panel>
      ) : null}
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    box: { minHeight: 160, fontSize: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, color: colors.text, textAlignVertical: 'top' },
    line: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, color: colors.text },
  }),
);
