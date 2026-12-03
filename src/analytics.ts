import AsyncStorage from '@react-native-async-storage/async-storage';
import { sendEvent } from './server';

// Anonymous analytics: a random id made on this device, the event name and the screen name. No card data, no email.
const KEY = 'pokeasset.anon';
let anon: string | null = null;
let last = '';

async function id(): Promise<string> {
  if (anon) return anon;
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved) return (anon = saved);
  } catch {
    // storage unavailable
  }
  anon = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  try {
    await AsyncStorage.setItem(KEY, anon);
  } catch {
    // fine: new id next time
  }
  return anon;
}

export async function track(name: string, screen?: string) {
  try {
    sendEvent(await id(), name, screen);
  } catch {
    // never break the app
  }
}

/** Call on every navigation change; sends one screen_view per new screen. */
export function trackScreen(screen?: string) {
  if (!screen || screen === last) return;
  last = screen;
  track('screen_view', screen);
}
