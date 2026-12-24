import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from './theme';
import { useStore } from './store';
import { useShowMore } from './features';

type Item = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** [route, params] */
  go: [string, object?];
};

const tab = (screen: string): [string, object] => ['Tabs', { screen }];
const stub = (title: string, eyebrow: string): [string, object] => ['Placeholder', { title, eyebrow }];

export const MENU: { section: string; items: Item[] }[] = [
  {
    section: 'Main',
    items: [
      { label: 'What\'s in my box?', icon: 'archive-outline', go: ['Shoebox'] },
      { label: 'Scan a card', icon: 'scan-outline', go: tab('Scan') },
      { label: 'Scan a binder page', icon: 'grid-outline', go: ['BinderScan'] },
      { label: 'Price check', icon: 'pricetag-outline', go: tab('Check') },
      { label: 'Where to sell', icon: 'location-outline', go: tab('Sell') },
      { label: 'Scam check a message', icon: 'shield-checkmark-outline', go: ['ScamCheck'] },
      { label: 'Ask the assistant', icon: 'chatbubbles-outline', go: tab('Assistant') },
      { label: 'Is it worth grading?', icon: 'speedometer-outline', go: tab('GradeTab') },
    ],
  },
  {
    section: 'Account',
    items: [{ label: 'Account / Sign in', icon: 'person-circle-outline', go: ['Account'] }],
  },
  {
    section: 'Catalog',
    items: [
      { label: 'Card database', icon: 'search-outline', go: ['CardDatabase'] },
      { label: 'Card sets by era', icon: 'layers-outline', go: ['Sets'] },
      { label: 'Sealed products by set', icon: 'cube-outline', go: ['Sealed'] },
      { label: 'Sealed scanner', icon: 'barcode-outline', go: ['SealedScan'] },
    ],
  },
  {
    section: 'My portfolio',
    items: [
      { label: 'My collection', icon: 'library-outline', go: tab('Collection') },
      { label: 'My cards', icon: 'layers-outline', go: tab('Collection') },
      { label: 'Wishlist', icon: 'heart-outline', go: ['Wishlist'] },
      { label: 'Trade analyzer', icon: 'scale-outline', go: ['Trade'] },
      { label: 'Import & export', icon: 'swap-vertical-outline', go: ['ImportExport'] },
    ],
  },
  {
    section: 'Community',
    items: [
      { label: 'eBay listings', icon: 'pricetags-outline', go: tab('eBay') },
      { label: 'Deal finder', icon: 'flash-outline', go: ['Deals'] },
      { label: 'Seller tools', icon: 'briefcase-outline', go: ['Seller'] },
      { label: 'My sale staging', icon: 'storefront-outline', go: ['SaleStaging'] },
      { label: 'My orders', icon: 'receipt-outline', go: ['MyOrders'] },
    ],
  },
  {
    section: 'Business',
    items: [
      { label: 'Marketplace ops', icon: 'trending-up-outline', go: ['MarketOps'] },
      { label: 'PokéGrade', icon: 'speedometer-outline', go: ['Grade'] },
      { label: 'Data health', icon: 'server-outline', go: ['DataHealth'] },
    ],
  },
  {
    section: 'About',
    items: [
      { label: 'Send feedback', icon: 'chatbubble-ellipses-outline', go: ['Feedback'] },
      { label: 'Privacy policy', icon: 'lock-closed-outline', go: ['Legal', { doc: 'privacy' }] },
      { label: 'Terms of use', icon: 'document-text-outline', go: ['Legal', { doc: 'terms' }] },
    ],
  },
];

export default function MenuDrawer({ navigation }: { navigation: any }) {
  const { menuOpen, setMenuOpen } = useStore();
  const insets = useSafeAreaInsets();
  const close = () => setMenuOpen(false);
  const more = useShowMore();
  // Public visitors see the main five things and the About section. The other sections are for devices that switched them on.
  const groups = more ? MENU : MENU.filter((g) => g.section === 'Main' || g.section === 'About');

  return (
    <Modal transparent animationType="fade" visible={menuOpen} onRequestClose={close}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Pressable style={{ flex: 1, backgroundColor: colors.overlay }} onPress={close} />
        <View style={[d.drawer, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
          <View style={d.top}>
            <Text style={d.menuLabel}>MENU</Text>
            <Pressable style={d.close} onPress={close}>
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 10 }}>
            <Pressable
              style={[d.item, { borderWidth: 1.5, borderColor: colors.gold, borderRadius: 14, paddingHorizontal: 12, marginBottom: 18 }]}
              onPress={() => {
                close();
                navigation.navigate('Feedback', { from: 'Menu' });
              }}
            >
              <Ionicons name="chatbubble-ellipses" size={24} color={colors.gold} />
              <Text style={[d.itemText, { fontWeight: '700' }]}>Send feedback</Text>
            </Pressable>
            {groups.map((g) => (
              <View key={g.section} style={{ marginBottom: 14 }}>
                <Text style={d.section}>{g.section.toUpperCase()}</Text>
                {g.items.map((it) => (
                  <Pressable
                    key={it.label}
                    style={d.item}
                    onPress={() => {
                      close();
                      navigation.navigate(it.go[0], it.go[1]);
                    }}
                  >
                    <Ionicons name={it.icon} size={24} color={colors.muted} />
                    <Text style={d.itemText}>{it.label}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
          <View style={d.tip}>
            <Ionicons name="search-outline" size={16} color={colors.muted} />
            <Text style={{ color: colors.muted, fontSize: 15 }}>Tip: search works from any page</Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 18, paddingBottom: 18 }}>Created by Arya Dharminkumar Bidja</Text>
        </View>
      </View>
    </Modal>
  );
}

const d = themed(() => StyleSheet.create({
  drawer: { width: '70%', backgroundColor: colors.card, borderLeftWidth: 1, borderLeftColor: colors.border },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuLabel: { color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 14 },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { color: colors.muted, letterSpacing: 3, fontWeight: '700', fontSize: 14, marginVertical: 12, marginLeft: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 14, paddingVertical: 15, borderRadius: 16 },
  itemText: { color: colors.muted, fontSize: 20, fontWeight: '500' },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
}));
