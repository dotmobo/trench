import { describe, expect, it } from 'vitest';
import { getBest, setBest } from './best';

// Vitest tourne en node : stub minimal de localStorage.
const store = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (k: string): string | null => store.get(k) ?? null,
  setItem: (k: string, v: string): void => void store.set(k, v),
} as unknown as Storage;

describe('best score', () => {
  it('0 par défaut', () => {
    expect(getBest()).toBe(0);
  });

  it('enregistre un nouveau record', () => {
    expect(setBest(120)).toBe(true);
    expect(getBest()).toBe(120);
  });

  it('ignore un score plus bas', () => {
    expect(setBest(50)).toBe(false);
    expect(getBest()).toBe(120);
  });

  it('accepte un meilleur score', () => {
    expect(setBest(300)).toBe(true);
    expect(getBest()).toBe(300);
  });

  it('tronque les fractions', () => {
    setBest(999.7);
    expect(getBest()).toBe(999);
  });

  it('ignore les valeurs invalides', () => {
    expect(setBest(-5)).toBe(false);
    expect(setBest(0)).toBe(false);
    expect(getBest()).toBe(999);
  });
});