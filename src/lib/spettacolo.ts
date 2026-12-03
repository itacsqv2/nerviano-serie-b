/**
 * Calcoli puri per gli inserti animati (src/client/scena.ts e le pagine): le palette del tabellone,
 * le serie di vittorie e i messaggi del palleggio nascosto nel piede. Nessun accesso al DOM, così si possono testare.
 */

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
