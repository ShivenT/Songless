// Daily puzzle maths, shared by the server and the browser.
import { POOLS, type Genre } from "./songs";

const EPOCH = Date.UTC(2026, 0, 1); // Day #1
export const DURATIONS = [0.1, 0.5, 2, 7, 16]; // seconds unlocked per attempt
export const MAX_GUESSES = DURATIONS.length;

/** Puzzle number for a date; a new puzzle starts at midnight UTC. */
export function dayNumber(now = Date.now()): number {
  return Math.floor((now - EPOCH) / 86400000) + 1;
}

export function msUntilNextDay(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Order of songs for daily mode: a fixed shuffle per genre, so songs don't repeat until the pool cycles. */
export function dailyOrder(genre: Genre): number[] {
  const n = POOLS[genre].length;
  const order = Array.from({ length: n }, (_, i) => i);
  const rand = mulberry32(hash("songless-" + genre));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function dailyIndex(genre: Genre, day: number): number {
  const order = dailyOrder(genre);
  return order[(((day - 1) % order.length) + order.length) % order.length];
}
