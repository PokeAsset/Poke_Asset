import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, themed } from './theme';
import { Btn, Panel } from './ui';
import { sendFeedback } from './server';

/**
 * A big, hard-to-miss "How did we do?" box. Thumbs up or down, an optional note, one tap to send.
 * It goes to the same place as the Send feedback screen (and on to your Excel link if you set one up).
 */
export default function FeedbackBox({ page, context, title = 'How did we do?', ask = 'Was this useful?' }: { page: string; context?: string; title?: string; ask?: string }) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!vote) return;
    setBusy(true);
    setError('');
    try {
      const note = text.trim() || (vote === 'up' ? 'Helpful' : 'Not right');
      const msg = `[${vote === 'up' ? 'Thumbs up' : 'Thumbs down'}${context ? ` · ${context}` : ''}] ${note}`;
      await sendFeedback(vote === 'up' ? 'praise' : 'bug', msg.slice(0, 2000), '', page);
      setDone(true);
    } catch (e: any) {
      setError(e?.message ?? 'Could not send. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Panel border={colors.green} style={{ gap: 6, alignItems: 'center', paddingVertical: 20 }}>
        <Ionicons name="checkmark-circle" size={36} color={colors.green} />
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>Thank you!</Text>
        <Text style={{ color: colors.muted, textAlign: 'center' }}>Your feedback was sent. It really does help.</Text>
      </Panel>
    );
  }

  return (
    <Panel border={colors.gold} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="chatbubble-ellipses" size={22} color={colors.gold} />
        <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800' }}>{title}</Text>
      </View>
      <Text style={{ color: colors.muted, fontSize: 16 }}>{ask}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={() => setVote('up')} style={[s.vote, vote === 'up' && { borderColor: colors.green, backgroundColor: colors.tintGold }]}>
          <Ionicons name={vote === 'up' ? 'thumbs-up' : 'thumbs-up-outline'} size={24} color={vote === 'up' ? colors.green : colors.text} />
          <Text style={s.voteText}>Yes</Text>
        </Pressable>
        <Pressable onPress={() => setVote('down')} style={[s.vote, vote === 'down' && { borderColor: colors.red, backgroundColor: colors.tintGold }]}>
          <Ionicons name={vote === 'down' ? 'thumbs-down' : 'thumbs-down-outline'} size={24} color={vote === 'down' ? colors.red : colors.text} />
          <Text style={s.voteText}>Not really</Text>
        </Pressable>
      </View>
      {vote ? (
        <>
          <TextInput
            style={s.box}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1500}
            placeholder={vote === 'down' ? 'What was wrong or missing? (optional)' : 'Anything you would add? (optional)'}
            placeholderTextColor={colors.muted}
          />
          <Btn kind="gold" icon="send-outline" label={busy ? 'Sending…' : 'Send feedback'} disabled={busy} onPress={send} />
        </>
      ) : null}
      {error ? <Text style={{ color: colors.red }}>{error}</Text> : null}
    </Panel>
  );
}

const s = themed(() =>
  StyleSheet.create({
    vote: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 14 },
    voteText: { color: colors.text, fontSize: 17, fontWeight: '600' },
    box: { minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, color: colors.text, textAlignVertical: 'top' },
  }),
);
