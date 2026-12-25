// Passes the scanned card (and its front photo) from the Scan screen to the Grade screen without putting a big photo in the web address.
import type { Card } from './types';
import type { PhotoData } from './ui';

let pending: { card: Card; front: PhotoData | null } | null = null;
export const setHandoff = (card: Card, front: PhotoData | null) => {
  pending = { card, front };
};
export const takeHandoff = () => {
  const p = pending;
  pending = null;
  return p;
};
