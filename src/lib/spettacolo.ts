/**
 * Calcoli puri per gli inserti animati (src/client/scena.ts e le pagine): le palette del tabellone,
 * le serie di vittorie, i messaggi del palleggio nascosto nel piede e gli inserti delle pagine. Nessun accesso al DOM.
 */
import { parziali, type Rilevazione } from './partita-in-corso.ts';

/** Quante palette gira una cifra prima di fermarsi su quella giusta. */
export const GIRI_PALETTA = 6;

/**
 * Fotogrammi di un tabellone a palette: come quelli veri, ogni cifra scorre in ordine (… 7, 8, 9, 0, 1 …)
 * fino a quella finale; lettere, segni e spazi restano fermi. Le cifre più a destra girano qualche volta in più,
 * così il numero non si ferma tutto insieme. L'ultimo fotogramma è sempre il testo finale.
 */
export function fotogrammiPalette(finale: string, giri = GIRI_PALETTA): string[] {
  const caratteri = [...finale];
  const cifre = caratteri.map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
  if (!cifre.length || giri <= 0) return [finale];
  const passi = cifre.map((_, k) => giri + k * 2);
  const totale = Math.max(...passi);
  const out: string[] = [];
  for (let f = 0; f <= totale; f++) {
    const riga = [...caratteri];
    cifre.forEach((i, k) => {
      const mancano = Math.max(0, passi[k]! - f);
      riga[i] = String((Number(caratteri[i]) - mancano + 1000) % 10);
    });
    out.push(riga.join(''));
  }
  return out;
}

export type Esito = 'V' | 'P' | null;

export interface Serie {
  /** indici (nell'elenco ricevuto) delle partite della serie più lunga di vittorie, la più recente a parità */
  migliore: number[];
  /** vittorie consecutive nelle ultime partite giocate (0 se l'ultima è persa) */
  inCorso: number;
}

/**
 * Serie di vittorie in un calendario. Le voci null (riposo o partita da giocare) non interrompono la serie:
 * contano solo le partite giocate, nell'ordine dato.
 */
export function serieVittorie(esiti: Esito[]): Serie {
  let migliore: number[] = [];
  let corrente: number[] = [];
  for (let i = 0; i < esiti.length; i++) {
    const e = esiti[i];
    if (e === 'V') {
      corrente.push(i);
      if (corrente.length >= migliore.length) migliore = [...corrente];
    } else if (e === 'P') {
      corrente = [];
    }
  }
  return { migliore, inCorso: corrente.length };
}

/** Il messaggio del contatore di palleggi (easter egg del piede). */
export function messaggioPalleggi(n: number): string {
  if (n <= 0) return '';
  const base = n === 1 ? '1 palleggio' : `${n} palleggi`;
  if (n >= 24) return `${base}: oltre i 24 secondi, infrazione!`;
  if (n >= 10) return `${base}: sei pronto per la Serie B.`;
  if (n >= 5) return `${base}: bel controllo di palla.`;
  return base;
}

/** Fotogramma per le Web Animations (stessa forma di quelli di src/lib/scene.ts). */
export type Passo = {
  offset: number;
  transform: string;
  easing?: string;
};

/**
 * Palla che saltella da una tacca all'altra (calendario): a ogni tacca tocca terra, tra una e l'altra fa un arco.
 * xs: posizioni delle tacche in ordine; terra: y del centro della palla appoggiata; alto: y nel punto più alto.
 * Restituisce i fotogrammi del movimento orizzontale (costante) e verticale (parabole).
 */
export function saltiPalla(xs: readonly number[], terra: number, alto: number): { x: Passo[]; y: Passo[] } {
  if (xs.length < 2) {
    const x0 = xs[0] ?? 0;
    return { x: [{ offset: 0, transform: `translateX(${x0}px)` }, { offset: 1, transform: `translateX(${x0}px)` }], y: [{ offset: 0, transform: `translateY(${terra}px)` }, { offset: 1, transform: `translateY(${terra}px)` }] };
  }
  const n = xs.length - 1;
  const x: Passo[] = xs.map((v, i) => ({ offset: i / n, transform: `translateX(${v}px)`, easing: 'linear' }));
  const y: Passo[] = [];
  for (let i = 0; i < n; i++) {
    y.push({ offset: i / n, transform: `translateY(${terra}px)`, easing: 'cubic-bezier(0.33, 0.66, 0.66, 1)' });
    // i salti si abbassano un po' verso la fine, come una palla che perde energia
    const h = alto + (terra - alto) * 0.35 * (i / n);
    y.push({ offset: (i + 0.5) / n, transform: `translateY(${h}px)`, easing: 'cubic-bezier(0.33, 0, 0.66, 0.34)' });
  }
  y.push({ offset: 1, transform: `translateY(${terra}px)` });
  return { x, y };
}

/**
 * Posizioni guadagnate (positivo) o perse (negativo) da ogni squadra rispetto a una classifica precedente.
 * Le squadre che non c'erano prima restano fuori.
 */
export function movimenti(
  prima: readonly { squadra: string; posizione: number }[],
  ora: readonly { squadra: string; posizione: number }[],
): Map<string, number> {
  const pos = new Map(prima.map((r) => [r.squadra, r.posizione]));
  const out = new Map<string, number>();
  for (const r of ora) {
    const p = pos.get(r.squadra);
    if (p != null) out.set(r.squadra, p - r.posizione);
  }
  return out;
}

/** Testo per i lettori di schermo di un movimento in classifica. */
export function testoMovimento(m: number): string {
  if (m === 0) return 'stessa posizione della giornata precedente';
  const n = Math.abs(m);
  return `${m > 0 ? 'sale' : 'scende'} di ${n} ${n === 1 ? 'posizione' : 'posizioni'} rispetto alla giornata precedente`;
}

/** Partita decisa allo scadere: scarto di al massimo `soglia` punti. */
export const alFotofinish = (a: number | null | undefined, b: number | null | undefined, soglia = 3): boolean =>
  a != null && b != null && a !== b && Math.abs(a - b) <= soglia;

/**
 * Partita in corso: c'è un quarto appena chiuso (letto a fine quarto) con Nerviano avanti nel parziale?
 * Si confrontano le letture prima e dopo l'ultimo inserimento, così si festeggia una volta sola.
 */
export function quartoVinto(prima: Rilevazione[], dopo: Rilevazione[]): { quarto: number; scarto: number } | null {
  const chiusiPrima = new Set(parziali(prima).filter((p) => p.completo).map((p) => p.quarto));
  for (const p of parziali(dopo)) {
    if (!p.completo || chiusiPrima.has(p.quarto)) continue;
    if (p.noi > p.loro) return { quarto: p.quarto, scarto: p.noi - p.loro };
  }
  return null;
}
