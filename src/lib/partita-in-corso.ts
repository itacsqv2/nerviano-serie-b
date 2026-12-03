/**
 * «Partita in corso»: calcoli del segnapunti a inserimento manuale (pagina /partita-in-corso/).
 * Funzioni pure, usate dal browser (src/client/partita-in-corso.ts) e testate con vitest.
 *
 * Nel sito ci sono solo i punti finali per giocatore: niente parziali, falli o tiri. Quindi qui non c'è
 * nessuna simulazione: ritmo e proiezione sono semplici proporzioni sul punteggio inserito a mano,
 * e la «stima sulle medie» è la media aritmetica di due medie stagionali. Vanno sempre presentate come tali.
 *
 * Regole FIBA usate (in vigore in Serie B Interregionale):
 * - 4 quarti da 10 minuti, supplementari da 5;
 * - falli di squadra: dal 5° fallo nel quarto si tirano i liberi («bonus» dopo 4 falli);
 *   i falli dei supplementari contano come del 4° quarto;
 * - sospensioni: 2 nel primo tempo, 3 nel secondo (al massimo 2 negli ultimi 2 minuti del 4° quarto), 1 per supplementare.
 */

export const DURATA_QUARTO = 10;
export const DURATA_SUPPLEMENTARE = 5;
export const FALLI_PER_BONUS = 4;
export const CHIAVE_ARCHIVIO = 'nerviano-partita-in-corso';

export type Lato = 'noi' | 'loro';

/** Un punteggio letto al palazzetto: quarto (5 = primo supplementare), minuti giocati nel quarto, punti. */
export interface Rilevazione {
  quarto: number;
  minuto: number;
  noi: number;
  loro: number;
}

export interface Stato {
  versione: 1;
  /** id della partita (numero gara FIP) */
  partita: string | null;
  rilevazioni: Rilevazione[];
  /** punti segnati da ogni giocatore di Nerviano, per id PlayBasket */
  punti: Record<string, number>;
  /** falli di squadra per quarto (indice 0 = 1° quarto); i supplementari si sommano al 4° */
  falli: Record<Lato, number[]>;
  /** sospensioni usate per frazione (0 = primo tempo, 1 = secondo tempo, 2… = supplementari) */
  timeout: Record<Lato, number[]>;
  /** quarto in corso per falli e sospensioni */
  quarto: number;
  finita: boolean;
}

export const statoVuoto = (partita: string | null = null): Stato => ({
  versione: 1,
  partita,
  rilevazioni: [],
  punti: {},
  falli: { noi: [0, 0, 0, 0], loro: [0, 0, 0, 0] },
  timeout: { noi: [0, 0], loro: [0, 0] },
  quarto: 1,
  finita: false,
});

export const durataQuarto = (q: number): number => (q <= 4 ? DURATA_QUARTO : DURATA_SUPPLEMENTARE);

/** «1° quarto», «4° quarto», «1° supplementare». */
export const nomeQuarto = (q: number): string => (q <= 4 ? `${q}° quarto` : `${q - 4}° supplementare`);

/** Minuti di gioco trascorsi dall'inizio della partita. */
export function minutiGiocati(quarto: number, minuto: number): number {
  let tot = 0;
  for (let q = 1; q < quarto; q++) tot += durataQuarto(q);
  return tot + Math.min(Math.max(0, minuto), durataQuarto(quarto));
}

const arrotonda1 = (v: number): number => Math.round(v * 10) / 10;

/** Ritmo: punti ogni 10 minuti di gioco (cioè «a quarto»). null a partita appena iniziata. */
export function ritmo(r: Rilevazione): Record<Lato, number> | null {
  const min = minutiGiocati(r.quarto, r.minuto);
  if (min <= 0) return null;
  return { noi: arrotonda1((r.noi / min) * DURATA_QUARTO), loro: arrotonda1((r.loro / min) * DURATA_QUARTO) };
}

/**
 * Proiezione del finale tenendo lo stesso ritmo fino al 40° minuto: una proporzione, non una previsione.
 * Nei supplementari la partita è oltre i 40 minuti e la proiezione coincide con il punteggio.
 */
export function proiezione(r: Rilevazione): Record<Lato, number> | null {
  const min = minutiGiocati(r.quarto, r.minuto);
  if (min <= 0) return null;
  if (r.quarto > 4) return { noi: r.noi, loro: r.loro };
  const k = (4 * DURATA_QUARTO) / min;
  return { noi: Math.round(r.noi * k), loro: Math.round(r.loro * k) };
}

/** Stima sulle medie: media tra i punti che una squadra segna di solito e quelli che l'altra subisce di solito. */
export function stimaSulleMedie(mediaFatti: number | null, mediaSubitiAvversario: number | null): number | null {
  if (mediaFatti == null || mediaSubitiAvversario == null) return null;
  return arrotonda1((mediaFatti + mediaSubitiAvversario) / 2);
}

/** Scarto tra un valore (punteggio proiettato o reale) e una media; null se manca uno dei due. */
export const scarto = (valore: number | null, riferimento: number | null): number | null =>
  valore == null || riferimento == null ? null : arrotonda1(valore - riferimento);

/** Ordina le rilevazioni nel tempo di gioco (a parità, l'ultima inserita vince). */
export function inOrdine(rilevazioni: Rilevazione[]): Rilevazione[] {
  return rilevazioni
    .map((r, i) => ({ r, i }))
    .sort((a, b) => minutiGiocati(a.r.quarto, a.r.minuto) - minutiGiocati(b.r.quarto, b.r.minuto) || a.i - b.i)
    .map((x) => x.r);
}

export const ultima = (rilevazioni: Rilevazione[]): Rilevazione | null => inOrdine(rilevazioni).at(-1) ?? null;

export interface Parziale {
  quarto: number;
  noi: number;
  loro: number;
  /** true se il punteggio è stato letto a fine quarto */
  completo: boolean;
}

/** Punti segnati in ciascun quarto, dalla differenza tra le ultime letture di quarti consecutivi. */
export function parziali(rilevazioni: Rilevazione[]): Parziale[] {
  const perQuarto = new Map<number, Rilevazione>();
  for (const r of inOrdine(rilevazioni)) perQuarto.set(r.quarto, r);
  const quarti = [...perQuarto.keys()].sort((a, b) => a - b);
  const out: Parziale[] = [];
  let prima = { noi: 0, loro: 0 };
  for (const q of quarti) {
    const r = perQuarto.get(q)!;
    out.push({ quarto: q, noi: r.noi - prima.noi, loro: r.loro - prima.loro, completo: r.minuto >= durataQuarto(q) });
    prima = { noi: r.noi, loro: r.loro };
  }
  return out;
}

/** Controlla una nuova lettura rispetto alla precedente: messaggio d'errore in italiano, oppure null se va bene. */
export function controllaRilevazione(nuova: Rilevazione, precedenti: Rilevazione[]): string | null {
  if (!Number.isInteger(nuova.quarto) || nuova.quarto < 1 || nuova.quarto > 8) return 'Quarto non valido.';
  if (!(nuova.minuto >= 0 && nuova.minuto <= durataQuarto(nuova.quarto))) return `I minuti giocati nel quarto vanno da 0 a ${durataQuarto(nuova.quarto)}.`;
  for (const lato of ['noi', 'loro'] as const) {
    const v = nuova[lato];
    if (!Number.isInteger(v) || v < 0 || v > 250) return 'Il punteggio deve essere un numero intero tra 0 e 250.';
  }
  const t = minutiGiocati(nuova.quarto, nuova.minuto);
  const prima = inOrdine(precedenti).filter((r) => minutiGiocati(r.quarto, r.minuto) <= t).at(-1);
  if (prima && (nuova.noi < prima.noi || nuova.loro < prima.loro)) return 'Il punteggio è più basso di quello inserito prima: controlla i numeri.';
  return null;
}

/** Falli di squadra nel quarto (supplementari sommati al 4°) e stato del bonus. */
export function bonus(falli: number[], quarto: number): { falli: number; inBonus: boolean } {
  const n = falli[Math.min(quarto, 4) - 1] ?? 0;
  return { falli: n, inBonus: n >= FALLI_PER_BONUS };
}

/** Frazione per le sospensioni: 0 = primo tempo, 1 = secondo tempo, 2… = supplementari. */
export const frazione = (quarto: number): number => (quarto <= 2 ? 0 : quarto <= 4 ? 1 : quarto - 3);

/** Sospensioni a disposizione in una frazione. */
export const timeoutDisponibili = (fr: number): number => (fr === 0 ? 2 : fr === 1 ? 3 : 1);

/** Nome della frazione per le sospensioni. */
export const nomeFrazione = (fr: number): string => (fr === 0 ? 'primo tempo' : fr === 1 ? 'secondo tempo' : `${fr - 1}° supplementare`);

const intero = (v: unknown, max = 999): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);

/** Aggiunge (o toglie) punti a un giocatore, senza scendere sotto zero. */
export function aggiungiPunti(stato: Stato, giocatore: string, delta: number): Stato {
  const ora = stato.punti[giocatore] ?? 0;
  return { ...stato, punti: { ...stato.punti, [giocatore]: Math.max(0, ora + delta) } };
}

/** Cambia un contatore (falli o sospensioni) del quarto o della frazione in corso, tra 0 e un massimo. */
export function cambiaContatore(stato: Stato, tipo: 'falli' | 'timeout', lato: Lato, delta: number): Stato {
  const indice = tipo === 'falli' ? Math.min(stato.quarto, 4) - 1 : frazione(stato.quarto);
  const massimo = tipo === 'falli' ? 30 : timeoutDisponibili(frazione(stato.quarto));
  const lista = [...stato[tipo][lato]];
  while (lista.length <= indice) lista.push(0);
  lista[indice] = Math.min(massimo, Math.max(0, (lista[indice] ?? 0) + delta));
  return { ...stato, [tipo]: { ...stato[tipo], [lato]: lista } };
}

/**
 * Legge uno stato salvato (localStorage) senza fidarsi del contenuto: tutto ciò che non torna si azzera.
 * Restituisce uno stato vuoto se il dato è illeggibile o di un'altra versione.
 */
export function normalizzaStato(x: unknown): Stato {
  if (!x || typeof x !== 'object' || (x as { versione?: unknown }).versione !== 1) return statoVuoto();
  const o = x as Record<string, unknown>;
  const lista = (v: unknown, n: number, max: number) => {
    const a = Array.isArray(v) ? v.slice(0, 8).map((y) => intero(y, max)) : [];
    while (a.length < n) a.push(0);
    return a;
  };
  const coppia = (v: unknown, n: number, max: number): Record<Lato, number[]> => {
    const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return { noi: lista(c.noi, n, max), loro: lista(c.loro, n, max) };
  };
  const rilevazioni = Array.isArray(o.rilevazioni)
    ? o.rilevazioni
        .slice(0, 200)
        .map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>) : {}))
        .map((r) => ({ quarto: intero(r.quarto, 8), minuto: typeof r.minuto === 'number' ? r.minuto : -1, noi: intero(r.noi, 250), loro: intero(r.loro, 250) }))
        .filter((r) => r.quarto >= 1 && r.minuto >= 0 && r.minuto <= durataQuarto(r.quarto))
    : [];
  const punti: Record<string, number> = {};
  if (o.punti && typeof o.punti === 'object') {
    for (const [k, v] of Object.entries(o.punti as Record<string, unknown>).slice(0, 60)) if (/^\d+$/.test(k)) punti[k] = intero(v, 250);
  }
  return {
    versione: 1,
    partita: typeof o.partita === 'string' && /^\d{6}$/.test(o.partita) ? o.partita : null,
    rilevazioni,
    punti,
    falli: coppia(o.falli, 4, 30),
    timeout: coppia(o.timeout, 2, 3),
    quarto: Math.max(1, intero(o.quarto, 8)),
    finita: o.finita === true,
  };
}

export interface GiocatoreSegnapunti {
  id: string;
  nome: string;
  media: number | null;
}

export interface Riepilogo {
  finale: Rilevazione | null;
  parziali: Parziale[];
  /** giocatori con almeno un punto, dal migliore */
  marcatori: { id: string; nome: string; punti: number; media: number | null; scarto: number | null }[];
  /** punti segnati dai giocatori inseriti nel segnapunti */
  puntiGiocatori: number;
  /** differenza tra il punteggio di squadra e la somma dei giocatori (punti non attribuiti) */
  nonAttribuiti: number | null;
  falli: Record<Lato, number>;
  timeout: Record<Lato, number>;
}

/** Riepilogo di fine partita a partire dallo stato del segnapunti. */
export function riepilogo(stato: Stato, giocatori: GiocatoreSegnapunti[]): Riepilogo {
  const finale = ultima(stato.rilevazioni);
  const marcatori = giocatori
    .map((g) => ({ id: g.id, nome: g.nome, punti: stato.punti[g.id] ?? 0, media: g.media, scarto: scarto(stato.punti[g.id] ?? 0, g.media) }))
    .filter((g) => g.punti > 0)
    .sort((a, b) => b.punti - a.punti || a.nome.localeCompare(b.nome, 'it'));
  const puntiGiocatori = marcatori.reduce((s, g) => s + g.punti, 0);
  const somma = (a: number[]) => a.reduce((s, v) => s + v, 0);
  return {
    finale,
    parziali: parziali(stato.rilevazioni),
    marcatori,
    puntiGiocatori,
    nonAttribuiti: finale ? finale.noi - puntiGiocatori : null,
    falli: { noi: somma(stato.falli.noi), loro: somma(stato.falli.loro) },
    timeout: { noi: somma(stato.timeout.noi), loro: somma(stato.timeout.loro) },
  };
}
