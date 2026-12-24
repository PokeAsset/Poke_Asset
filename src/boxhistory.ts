// "Box value over time": one reading per day, kept on this device only.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'pokeasset.boxvalue';
export type BoxPoint = { date: string; price: number };
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Pure: today's value replaces today's earlier reading; keeps the last 400 days. */
export function upsertPoint(list: BoxPoint[], date: string, price: number): BoxPoint[] {
  const rest = list.filter((p) => p.date !== date);
  return [...rest, { date, price: Math.round(price * 100) / 100 }].sort((a, b) => a.date.localeCompare(b.date)).slice(-400);
}

export function useBoxHistory(value: number): BoxPoint[] {
  const [points, setPoints] = useState<BoxPoint[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      let list: BoxPoint[] = [];
      try {
        const raw = await AsyncStorage.getItem(KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) list = parsed.filter((p) => p && typeof p.date === 'string' && typeof p.price === 'number');
      } catch {
        // start empty
      }
      if (value > 0) {
        list = upsertPoint(list, today(), value);
        AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
      }
      if (live) setPoints(list);
    })();
    return () => {
      live = false;
    };
  }, [Math.round(value * 100)]);
  return points;
}
