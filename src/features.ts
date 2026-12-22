import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The app's public face shows five things: your box, scan a card, price check, where to sell, and grading.
 * Everything else is still in the code but hidden from the menus, tabs and Home screen.
 *
 * To see the hidden parts on YOUR device, open the site once with ?more=1 on the end (for example
 * https://your-site/?more=1). Open it with ?more=0 to hide them again. This only changes what is shown on that device.
 * It is not a security lock: anything private is protected on the server, not here.
 */
const KEY = 'pokeasset.more';
let more = false;
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const set = (v: boolean) => {
  if (v === more) return;
  more = v;
  emit();
};

async function start() {
  if (started) return;
  started = true;
  let fromUrl: string | null = null;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      fromUrl = new URLSearchParams(window.location.search).get('more');
    }
  } catch {
    // no address available
  }
  if (fromUrl === '1' || fromUrl === '0') {
    set(fromUrl === '1');
    AsyncStorage.setItem(KEY, fromUrl).catch(() => {});
    return;
  }
  try {
    set((await AsyncStorage.getItem(KEY)) === '1');
  } catch {
    // stays hidden
  }
}

/** True on devices where the hidden features were switched on. */
export function useShowMore(): boolean {
  useEffect(() => {
    start();
  }, []);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => more,
    () => more,
  );
}
