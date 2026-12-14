import React from 'react';
import { Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { colors } from '../theme';
import { PageHead, Panel, Screen } from '../ui';

// Set EXPO_PUBLIC_CONTACT_EMAIL in Vercel to show your support address on these pages.
const CONTACT = (process.env.EXPO_PUBLIC_CONTACT_EMAIL ?? '').trim() || '(support email not set yet)';
const CREATOR = 'Arya Dharminkumar Bidja';
const UPDATED = 'November 2026';

type Section = { h: string; p: string[] };

const PRIVACY: Section[] = [
  {
    h: 'Who we are',
    p: [`PokéAsset is a Pokémon card and sealed product tracker created by ${CREATOR}. Contact: ${CONTACT}.`],
  },
  {
    h: 'What we collect',
    p: [
      'Account: your email address and a password (stored by our account provider, Supabase, not by us in readable form).',
      'Your collection, wishlist and settings, if you are signed in, so they can be saved to your account and opened on other devices.',
      'Listings you create in My sale staging, including any photos you upload, and orders or reports you make.',
      'Questions you type into the assistant. They are sent to Google (Gemini) to produce an answer.',
      'Basic technical logs kept by our hosting provider (Vercel), such as your IP address and the pages requested.',
    ],
  },
  {
    h: 'How we use it',
    p: [
      'To run the app: sign you in, save your collection, show prices, answer assistant questions and operate listings.',
      'To keep the service safe and working, for example limiting abuse and fixing errors. We count daily assistant and scan use per visitor, using a one-way scrambled form of your network address, to keep costs under control.',
      'To learn which screens are used, we record anonymous events (the screen name and a random id made on your device). No names, emails or card details are included.',
      'To keep prices fresh, once a day our server reads the card ids (not names or emails) in saved collections, wishlists and alerts and refreshes those cards.',
      'If you send feedback, we store the message and the email you choose to add. We may copy it into a spreadsheet that only the app owner can open.',
      'We do not sell your personal information.',
    ],
  },
  {
    h: 'Services that handle data for us',
    p: [
      'Supabase (accounts and saved data), Vercel (hosting), Google Gemini (assistant answers), and price and card data providers such as pokemontcg.io and PokeTrace, which receive search terms but not your account details.',
      'When you tap an eBay or TCGplayer link you leave PokéAsset and that site\'s own privacy policy applies. eBay links may be affiliate links, so eBay may place tracking cookies and PokéAsset can earn a commission.',
    ],
  },
  {
    h: 'Your choices',
    p: [
      'You can delete your account and its saved data at any time in Account → Delete my account.',
      `You can ask questions or request your data by emailing ${CONTACT}.`,
      'Signed-out use keeps your collection only on your device.',
    ],
  },
  {
    h: 'Children',
    p: ['PokéAsset is not directed at children under 13, and we do not knowingly collect their information.'],
  },
  {
    h: 'Changes',
    p: ['We may update this policy. The date at the top shows the latest version.'],
  },
];

const TERMS: Section[] = [
  {
    h: 'About PokéAsset',
    p: [
      `PokéAsset is created by ${CREATOR}. It is an independent app and is not affiliated with, endorsed by or sponsored by Nintendo, Creatures Inc., GAME FREAK, The Pokémon Company, TCGplayer or eBay. Pokémon and related names are trademarks of their owners.`,
    ],
  },
  {
    h: 'Prices and information',
    p: [
      'Prices, values and the assistant\'s answers come from third parties and can be wrong, late or incomplete. They are for information only and are not financial or investment advice.',
      'Always check the live price on the seller\'s own page before you buy or sell.',
    ],
  },
  {
    h: 'Listings, eBay and other sites',
    p: [
      'PokéAsset does not process payments, hold money, ship items or guarantee any sale. Any deal is between the people involved, and eBay purchases happen on eBay under eBay\'s terms.',
      'Do not post anything illegal, misleading, counterfeit or that you do not have the right to share. We may remove listings or accounts that break these rules.',
    ],
  },
  {
    h: 'Your account',
    p: [
      'Keep your password private. You are responsible for activity on your account. You can delete your account at any time in Account → Delete my account.',
    ],
  },
  {
    h: 'Availability and liability',
    p: [
      'The app is provided "as is". We try to keep it running but cannot promise it will always be available or error free. To the extent the law allows, we are not liable for losses from using the app or relying on its prices.',
    ],
  },
  {
    h: 'Contact',
    p: [`Questions: ${CONTACT}.`],
  },
];

/** Menu → Privacy policy / Terms of use. These are plain-language starting texts: have a lawyer review them before a public launch. */
export default function Legal() {
  const route = useRoute<any>();
  const doc: 'privacy' | 'terms' = route.params?.doc === 'terms' ? 'terms' : 'privacy';
  const sections = doc === 'terms' ? TERMS : PRIVACY;
  return (
    <Screen>
      <PageHead eyebrow="Legal" title={doc === 'terms' ? 'Terms of use' : 'Privacy policy'} text={`Last updated ${UPDATED}.`} />
      {sections.map((s) => (
        <Panel key={s.h} style={{ gap: 8 }}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{s.h}</Text>
          {s.p.map((t, i) => (
            <Text key={i} style={{ color: colors.muted, lineHeight: 22 }}>
              {t}
            </Text>
          ))}
        </Panel>
      ))}
      <View style={{ height: 8 }} />
    </Screen>
  );
}
