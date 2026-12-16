import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Condition } from './types';

/**
 * Prices in the catalog are TCGplayer's Near Mint market prices. There is no price feed by condition, so a played card's
 * value is ESTIMATED as the Near Mint price times these rule-of-thumb factors. They are assumptions, not measured sales,
 * and the user can switch the adjustment off to see plain Near Mint prices.
 */
export const CONDITION_FACTORS: Record<Condition, number> = {
  Mint: 1,
  'Near Mint': 1,
  'Lightly Played': 0.85,
  'Moderately Played': 0.7,
  'Heavily Played': 0.5,
  Damaged: 0.3,
};

const KEY = 'pokeasset.condAdjust';
let on = true;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getCondAdjust = () => on;

export function setCondAdjust(v: boolean) {
  on = v;
  emit();
  AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
}

/** Reads the saved choice once at start-up. Default is on. */
export async function loadCondAdjust() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === '0' || raw === '1') {
      on = raw === '1';
      emit();
    }
  } catch {
    // keep the default
  }
}

export function useCondAdjust(): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => on,
    () => on,
  );
  return [v, setCondAdjust];
}

/** Factor applied to one raw copy, or 1 when the adjustment is off or the condition is unknown. */
export function conditionFactor(condition?: Condition | null): number {
  if (!on || !condition) return 1;
  return CONDITION_FACTORS[condition] ?? 1;
}
