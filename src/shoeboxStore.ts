import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BoxItem, MAX_ITEMS } from './shoebox';

// The box lives on this device only. No account is needed.
const KEY = 'pokeasset.shoebox';
let items: BoxItem[] = [];
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const valid = (x: any): x is BoxItem =>
  x && typeof x.id === 'string' && x.card && typeof x.card.id === 'string' && typeof x.card.name === 'string' && x.card.set && typeof x.qty === 'number';

async function load() {
  if (started) return;
  started = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && items.length === 0) {
      items = parsed.filter(valid).slice(0, MAX_ITEMS);
      emit();
    }
  } catch {
    // an unreadable box starts empty
  }
}

export function setBox(next: BoxItem[]) {
  items = next.slice(0, MAX_ITEMS);
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(() => {});
}

export const getBox = () => items;

/** The saved box, and a function to change it. */
export function useBox(): [BoxItem[], (fn: (prev: BoxItem[]) => BoxItem[]) => void] {
  useEffect(() => {
    load();
  }, []);
  const list = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => items,
    () => items,
  );
  return [list, (fn) => setBox(fn(items))];
}
