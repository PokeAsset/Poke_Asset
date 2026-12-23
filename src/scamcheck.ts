/**
 * Scam check for a message from a buyer. Looks for wording that shows up in common card-selling scams.
 * It is a checklist of warning signs, not proof either way: a message with no flags can still be a scam.
 */
export type FlagLevel = 'high' | 'medium';
export type Flag = { id: string; level: FlagLevel; title: string; why: string; tip: string };
export type ScamResult = { level: 'high' | 'medium' | 'none'; flags: Flag[] };

type Rule = Flag & { re: RegExp };

const RULES: Rule[] = [
  {
    id: 'overpay', level: 'high', title: 'Offers too much, then asks for money back',
    why: 'The classic overpayment scam: the buyer "accidentally" pays extra, then asks you to send the difference. The original payment is fake or gets reversed.',
    tip: 'Never send money back. Wait until the payment has fully cleared in your own account, and refund only through the site you sold on.',
    re: /(over\s?-?pa(y|id|yment)|too much|(send|refund|return|wire|give).{0,45}(difference|extra|balance|the rest|remaining))/i,
  },
  {
    id: 'paymethod', level: 'high', title: 'Asks for a risky way to pay',
    why: 'Gift cards, wire transfers, crypto and "friends and family" payments have no buyer or seller protection. Scammers prefer them because they are hard to reverse.',
    tip: 'Use a platform with seller protection, or cash in person.',
    re: /(gift\s?cards?|itunes card|apple card|steam card|bitcoin|crypto|usdt|wire transfer|western union|money\s?gram|(zelle|cash\s?app|venmo|paypal).{0,40}(friends|family|f&f|\bff\b)|(friends|family).{0,20}(zelle|cash\s?app|venmo|paypal))/i,
  },
  {
    id: 'shipfirst', level: 'high', title: 'Wants you to ship before payment clears',
    why: 'A screenshot or a "payment is pending" message is not money in your account. Scammers use fake proof to get the card shipped.',
    tip: 'Ship only after the money shows as available in your own account, not from an email or screenshot.',
    re: /(ship (it |them )?first|send (it |them )?first|(i'?ll|i will|will) pay (after|when|once|on)|payment (is |has been |was )?(pending|sent|done|made|processed|on (the )?way)|proof of payment|screenshot|payment (will )?clear)/i,
  },
  {
    id: 'agent', level: 'high', title: 'Says someone else will collect it',
    why: 'A "courier", "agent" or "my cousin will pick it up" lets the real buyer stay hidden and often comes with a fake payment.',
    tip: 'Deal only with the buyer, in person or through the site you listed on.',
    re: /(my (agent|courier|shipper|mover|driver|assistant|nephew|cousin|friend|shipping company)|(pick\s?-?up|collection) (agent|company)|arrange.{0,25}(pick\s?-?up|courier|collection))/i,
  },
  {
    id: 'link', level: 'high', title: 'Sends a link or asks you to verify something',
    why: 'Links to "confirm payment" or "verify your account" are often fake login pages that steal passwords.',
    tip: 'Never click a payment link from a buyer. Open the site yourself and check your account.',
    re: /(click (this|the|on) link|verify (your|the) (account|payment|identity)|confirm (your )?(payment|account|identity)|log\s?in to (receive|claim|release)|bit\.ly|tinyurl|https?:\/\/)/i,
  },
  {
    id: 'offsite', level: 'medium', title: 'Wants to move the chat off the site',
    why: 'Moving to text, WhatsApp or email removes the platform protections and records.',
    tip: 'Keep messages and payment inside the site where you listed.',
    re: /(whatsapp|telegram|signal app|hangouts|text me|email me|my (personal )?email|contact me (at|on|via)|outside (of )?(ebay|the app|facebook|the site))/i,
  },
  {
    id: 'rush', level: 'medium', title: 'Rushes you',
    why: 'Pressure to decide now stops you from checking the price or the buyer.',
    tip: 'Take your time. A real buyer will wait while you check a price.',
    re: /(today only|right now|urgent(ly)?|asap|immediately|hurry|last chance|before (i|someone|somebody) (else )?(change|buy|take|get)|need (it|them) (today|tonight|now))/i,
  },
  {
    id: 'sightunseen', level: 'medium', title: 'Buys without asking anything',
    why: 'Real collectors ask about condition and want photos. A buyer who wants everything, unseen, may not be planning to pay.',
    tip: 'Be wary of "I\'ll take it all" with no questions, especially on high-value cards.',
    re: /(i'?ll take (it|them|all)|i will take (it|them|all)|no need (for|to send) (photos|pictures|more)|(don'?t|do not) need (photos|pictures|details)|without (seeing|photos))/i,
  },
  {
    id: 'abroad', level: 'medium', title: 'Says they are far away or unavailable',
    why: 'Overseas, "deployed" or "traveling" is a common reason given to skip meeting and to use an agent.',
    tip: 'If you can\'t meet or use protected shipping and payment, skip it.',
    re: /(i'?m (currently |now )?(out of (the )?(country|town|state)|overseas|abroad|traveling|travelling|deployed)|(military|oil rig|offshore))/i,
  },
  {
    id: 'devalue', level: 'medium', title: 'Tries to talk the value down',
    why: 'Lines like "nobody will pay more" or "it might be fake" are common lowball tactics.',
    tip: 'Check the price yourself first, and compare at least one other buyer.',
    re: /(final offer|best (i|we) can do|(nobody|no one) (will|would|is going to) (pay|give|buy)|worth (nothing|very little|almost nothing)|(might|may|probably|looks) (be )?(fake|a fake|replica|reprint)|just (a )?(common|bulk))/i,
  },
];

export function checkMessage(text: string): ScamResult | null {
  const t = (text ?? '').trim();
  if (t.length < 8) return null;
  const flags: Flag[] = RULES.filter((r) => r.re.test(t)).map(({ re: _re, ...f }) => f);
  const level = flags.some((f) => f.level === 'high') ? 'high' : flags.length ? 'medium' : 'none';
  flags.sort((a, b) => (a.level === b.level ? 0 : a.level === 'high' ? -1 : 1));
  return { level, flags };
}
