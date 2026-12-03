/**
 * Contatori animati: lettura di un numero già scritto in italiano nella pagina («8,5», «1163», «12.345»)
 * e riscrittura di un valore intermedio con lo stesso formato. Funzioni pure, usate da src/client/animazioni.ts.
 */

export interface NumeroLetto {
  valore: number;
  decimali: number;
  /** testo dopo il numero, per esempio «ª» in «11ª» */
  suffisso: string;
}

/** «8,5» → 8.5 con 1 decimale; «1.163» → 1163; «11ª» → 11 con suffisso «ª». null se non è un numero (per esempio «—»). */
export function leggiNumero(testo: string): NumeroLetto | null {
  const m = /^\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\D*)$/.exec(testo);
  if (!m) return null;
  const intero = Number(m[1]!.replace(/\./g, ''));
  const decimali = m[2]?.length ?? 0;
  const valore = decimali ? Number(`${intero}.${m[2]}`) : intero;
  return { valore, decimali, suffisso: m[3]!.trim() };
}

/** Scrive un numero nel formato italiano con i decimali richiesti (stesso formato di f0/f1 in formato.ts). */
export function scriviNumero(v: number, decimali: number, suffisso = ''): string {
  const testo = new Intl.NumberFormat('it-IT', { minimumFractionDigits: decimali, maximumFractionDigits: decimali }).format(v);
  return `${testo}${suffisso}`;
}

/** Curva di rallentamento: veloce all'inizio, morbida alla fine. t tra 0 e 1. */
export const rallenta = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Valore del contatore al tempo t (0–1), arrotondato ai decimali del numero finale. */
export function valoreA(finale: number, decimali: number, t: number): number {
  const f = 10 ** decimali;
  return Math.round(finale * rallenta(t) * f) / f;
}
