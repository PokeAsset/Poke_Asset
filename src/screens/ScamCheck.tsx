import React, { useEffect, useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, radius } from '../theme';
import { Btn, PageHead, Panel, Screen } from '../ui';
import { track } from '../analytics';
import { checkMessage } from '../scamcheck';
import { SCAM_TIPS } from '../offer';

const EXAMPLE = 'I accidentally sent too much. Please send the difference back through Zelle. My courier will pick up the cards.';

export default function ScamCheck() {
  const nav = useNavigation<any>();
  const [text, setText] = useState('');
  useEffect(() => {
    track('scam_check_open', 'ScamCheck');
  }, []);
  const res = useMemo(() => checkMessage(text), [text]);
  const col = res?.level === 'high' ? colors.red : res?.level === 'medium' ? colors.amber : colors.green;

  return (
    <Screen>
      <PageHead
        eyebrow="Scam check"
        title="Does this message look like a scam?"
        text="Paste what the buyer wrote. We look for wording used in common card-selling scams. Nothing you paste is saved or sent anywhere."
      />
      <Panel style={{ gap: 10 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder="Paste the buyer's message here"
          placeholderTextColor={colors.muted}
          style={{ minHeight: 130, textAlignVertical: 'top', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 14, color: colors.text, fontSize: 16 }}
        />
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn label="Try an example" onPress={() => setText(EXAMPLE)} />
          {text ? <Btn label="Clear" onPress={() => setText('')} /> : null}
        </View>
      </Panel>

      {res ? (
        <Panel border={col} style={{ gap: 12 }}>
          <Text style={{ color: col, fontSize: 22, fontWeight: '800' }}>
            {res.level === 'high' ? 'Strong warning signs' : res.level === 'medium' ? 'Some warning signs' : 'No common scam wording found'}
          </Text>
          {res.flags.map((f) => (
            <View key={f.id} style={{ gap: 3, borderLeftWidth: 4, borderLeftColor: f.level === 'high' ? colors.red : colors.amber, paddingLeft: 12 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{f.title}</Text>
              <Text style={{ color: colors.muted }}>{f.why}</Text>
              <Text style={{ color: colors.text }}>What to do: {f.tip}</Text>
            </View>
          ))}
          {res.level === 'none' ? (
            <Text style={{ color: colors.muted }}>
              That does not mean it is safe. Scammers change their wording. Keep the usual rules below.
            </Text>
          ) : null}
          <Text style={{ color: colors.muted, fontSize: 13 }}>A checklist of warning signs, not proof either way.</Text>
        </Panel>
      ) : text.trim() ? (
        <Text style={{ color: colors.muted }}>Paste a little more of the message.</Text>
      ) : null}

      <Panel style={{ gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>Always</Text>
        {SCAM_TIPS.map((t) => (
          <Text key={t} style={{ color: colors.text }}>• {t}</Text>
        ))}
        <Btn icon="pricetag-outline" label="Check an offer" onPress={() => nav.navigate('Tabs', { screen: 'Check' })} />
      </Panel>
    </Screen>
  );
}
