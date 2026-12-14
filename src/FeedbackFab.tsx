import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed } from './theme';

/** A small floating "Feedback" button on every screen, so people never have to hunt through the menu. */
export default function FeedbackFab({ route, onPress }: { route?: string; onPress: () => void }) {
  if (!route || route === 'Feedback' || route === 'Assistant') return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Send feedback" style={s.fab}>
      <Ionicons name="chatbubble-ellipses" size={18} color="#1a1405" />
      <Text style={s.text}>Feedback</Text>
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    fab: {
      position: 'absolute',
      right: 14,
      bottom: 148,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.gold,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 999,
      shadowColor: '#000',
      shadowOpacity: 0.3,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 6,
    },
    text: { color: '#1a1405', fontSize: 15, fontWeight: '800' },
  }),
);
