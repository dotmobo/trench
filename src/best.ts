const KEY = 'ten-second-depths.best';

/** Meilleur score persistant (0 si localStorage indisponible ou invalide). */
export function getBest(): number {
  try {
    const v = Math.floor(Number(localStorage.getItem(KEY)));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

/** Enregistre le score s'il bat le record ; renvoie true si nouveau record. */
export function setBest(score: number): boolean {
  if (!(score > 0)) return false;
  const s = Math.floor(score);
  if (s <= getBest()) return false;
  try {
    localStorage.setItem(KEY, String(s));
    return true;
  } catch {
    return false;
  }
}