/**
 * Infografica della scheda giocatore: calcoli puri, senza DOM.
 * - colori della maglia leggibili sul pannello nero del tabellone (contrasto WCAG calcolato, non a occhio);
 * - anello delle presenze, «codice a barre» dei punti, percorso di carriera;
 * - profilo a più assi normalizzato sul girone (solo maggiorenni e con abbastanza partite);
 * - un dettaglio che dipende dal giocatore (altezza contro il ferro, serie in doppia cifra, ...).
 * Usa solo dati già presenti nel sito: punti per partita, presenze, carriera, altezza dove c'è. Niente falli, tiri o minuti.
 */
import { contrasto } from './colori.ts';
import { LIVELLI, type Gruppo } from './categorie.ts';
import type { RigaCarrieraCalc } from './giocatori.ts';

// ---------------------------------------------------------------- colori

/** Sfondo del pannello dell'infografica: --led-sfondo nei due temi (tests/infografica.test.ts verifica che coincidano con tokens.css). */
export const PANNELLO = ['#0c0b0f', '#050407'] as const;
/** Contrasto minimo dell'accento: 4,5 così vale anche per il testo, non solo per i grafici. */
export const MINIMO_ACCENTO = 4.5;

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const esa = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

/** Colore a metà strada: t = 0 dà `a`, t = 1 dà `b`. */
export const mescola = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return esa(x.map((v, i) => v + (y[i]! - v) * t));
};

/** Quanto un colore è «colorato» (0 grigio/nero/bianco, 1 colore pieno): max − min dei canali. */
export const vivacita = (hex: string): number => {
  const c = rgb(hex);
  return (Math.max(...c) - Math.min(...c)) / 255;
};

const leggibile = (c: string, sfondi: readonly string[], minimo: number) => sfondi.every((s) => contrasto(c, s) >= minimo);

/** Lo schiarisce verso il bianco a piccoli passi finché non si legge sugli sfondi. */
function schiarisci(c: string, sfondi: readonly string[], minimo: number): string {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const x = mescola(c, '#ffffff', Math.min(1, t));
    if (leggibile(x, sfondi, minimo)) return x;
  }
  return '#ffffff';
}

export interface ColoriSquadra { primario: string; secondario: string }

export interface ColoriInfografica {
  /** colore della maglia (fascia in alto) */
  maglia: string;
  /** filetto della fascia: il secondario, o l'accento se il secondario si perde sul nero */
  filetto: string;
  /** colore di grafici e dettagli, leggibile sul pannello (≥ 4,5:1) */
  accento: string;
  /** l'accento somiglia all'ambra del tabellone (maglie gialle o arancio): l'evidenza usa allora il bianco */
  comeLed: boolean;
}

/** --led del tabellone (uguale nei due temi; il test lo confronta con tokens.css). */
export const AMBRA_LED = '#ffb020';

/** Distanza tra due colori (RGB, 0–441). */
export const distanza = (a: string, b: string): number => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/**
 * Colori dell'infografica dalla maglia. Preferisce il colore «vero» della squadra: il primario se è un colore
 * e si legge, poi il secondario; altrimenti schiarisce il primario (blu scuro → azzurro) mantenendo la tinta.
 * Maglie bianche e nere (colori neutri): si usa quello dei due che si legge, cioè il bianco.
 * null se la squadra non ha colori: il componente usa allora l'ambra del tabellone.
 */
export function coloriInfografica(c: ColoriSquadra | null | undefined, sfondi: readonly string[] = PANNELLO, minimo = MINIMO_ACCENTO): ColoriInfografica | null {
  if (!c) return null;
  const COLORE = 0.25;
  const candidati = [c.primario, c.secondario];
  let accento = candidati.find((x) => vivacita(x) >= COLORE && leggibile(x, sfondi, minimo));
  accento ??= candidati.filter((x) => vivacita(x) >= COLORE).map((x) => schiarisci(x, sfondi, minimo))[0];
  accento ??= candidati.find((x) => leggibile(x, sfondi, minimo)) ?? schiarisci(c.primario, sfondi, minimo);
  const filetto = leggibile(c.secondario, sfondi, 3) ? c.secondario : accento;
  return { maglia: c.primario, filetto, accento, comeLed: distanza(accento, AMBRA_LED) < 110 };
}

// ---------------------------------------------------------------- partite e presenze

export interface PartitaSquadra {
  id: string;
  giornata: number;
  avversaria: string;
  casa: boolean;
  /** la squadra ha il tabellino di questa partita (se no, non si sa chi ha giocato) */
  conTabellino: boolean;
}

export type StatoSlot = 'giocata' | 'assente' | 'senza-tabellino';

export interface Slot extends PartitaSquadra {
  stato: StatoSlot;
  punti: number | null;
  migliore: boolean;
}

export interface CodiceBarre {
  slot: Slot[];
  presenze: number;
  /** partite della squadra con il tabellino: il denominatore dell'anello */
  conTabellino: number;
  /** partite giocate dalla squadra */
  giocate: number;
  massimo: number | null;
  media: number | null;
  /** quota di presenze tra le partite con tabellino, 0–1 (null se nessuna partita con tabellino) */
  quota: number | null;
}

/** Una barra per ogni partita giocata dalla squadra (in ordine di giornata), altezza = punti del giocatore. */
export function codiceBarre(partite: readonly PartitaSquadra[], punti: ReadonlyMap<string, number>): CodiceBarre {
  const ordinate = [...partite].sort((a, b) => a.giornata - b.giornata);
  const slot: Slot[] = ordinate.map((p) => {
    const pt = punti.get(p.id);
    const stato: StatoSlot = pt != null ? 'giocata' : p.conTabellino ? 'assente' : 'senza-tabellino';
    return { ...p, stato, punti: pt ?? null, migliore: false };
  });
  const giocate = slot.filter((s) => s.stato === 'giocata');
  const massimo = giocate.length ? Math.max(...giocate.map((s) => s.punti!)) : null;
  // la migliore è la prima partita con il massimo (se il massimo è 0 non c'è una partita migliore)
  const migliore = massimo ? giocate.find((s) => s.punti === massimo) : undefined;
  if (migliore) migliore.migliore = true;
  const conTabellino = slot.filter((s) => s.stato !== 'senza-tabellino').length;
  const somma = giocate.reduce((t, s) => t + s.punti!, 0);
  return {
    slot,
    presenze: giocate.length,
    conTabellino,
    giocate: slot.length,
    massimo,
    media: giocate.length ? Math.round((somma / giocate.length) * 10) / 10 : null,
    quota: conTabellino ? giocate.length / conTabellino : null,
  };
}

/** Arco dell'anello: lunghezza del tratto pieno su una circonferenza di raggio r. */
export const arcoAnello = (quota: number | null, r: number): { pieno: number; giro: number } => {
  const giro = 2 * Math.PI * r;
  return { pieno: giro * Math.min(1, Math.max(0, quota ?? 0)), giro };
};

/** Serie più lunga di partite consecutive della squadra con almeno `soglia` punti (un'assenza o un tabellino mancante la interrompono). */
export function serieMassima(slot: readonly Slot[], soglia = 10): { lunghezza: number; da: number; a: number } | null {
  type Serie = { lunghezza: number; da: number; a: number };
  let migliore: Serie | null = null;
  let lunghezza = 0;
  let da = 0;
  for (const s of slot) {
    if (s.stato === 'giocata' && s.punti! >= soglia) {
      if (!lunghezza) da = s.giornata;
      lunghezza += 1;
      if (!migliore || lunghezza > migliore.lunghezza) migliore = { lunghezza, da, a: s.giornata };
    } else lunghezza = 0;
  }
  return migliore;
}

// ---------------------------------------------------------------- carriera

export interface StagioneCarriera {
  stagione: string;
  /** media della stagione su tutte le squadre (giovanili escluse se ha giocato anche da senior) */
  media: number | null;
  presenze: number;
  /** livello più alto con almeno una presenza (o della riga principale se non ha giocato) */
  gruppo: Gruppo;
  senior: boolean;
  squadra: string;
}

export interface Tappa { squadra: string; da: string; a: string; stagioni: number; presenze: number; gruppi: Gruppo[] }

export interface PercorsoCarriera { stagioni: StagioneCarriera[]; tappe: Tappa[]; massimo: number }

const SIGLE: Record<Gruppo, string> = {
  'Serie A': 'A', 'Serie A2': 'A2', 'Serie B e B Nazionale': 'B', 'B Interregionale': 'B Int.', 'Serie C e regionali': 'C/reg.', Giovanili: 'Giov.',
};
export const siglaGruppo = (g: Gruppo): string => SIGLE[g];

const rangoGruppo = (g: Gruppo) => (g === 'Giovanili' ? LIVELLI.length : LIVELLI.indexOf(g));

/** Stagioni in ordine (una voce per stagione) e «tappe» (stagioni consecutive con la stessa squadra principale). */
export function percorsoCarriera(righe: readonly RigaCarrieraCalc[]): PercorsoCarriera {
  const perStagione = new Map<string, RigaCarrieraCalc[]>();
  for (const r of righe) perStagione.set(r.stagione, [...(perStagione.get(r.stagione) ?? []), r]);
  const stagioni: StagioneCarriera[] = [...perStagione.keys()].sort().map((st) => {
    const tutte = perStagione.get(st)!;
    const giocate = tutte.filter((r) => (r.presenze ?? 0) > 0);
    const conta = giocate.some((r) => r.senior) ? giocate.filter((r) => r.senior) : giocate;
    const presenze = conta.reduce((t, r) => t + (r.presenze ?? 0), 0);
    const punti = conta.reduce((t, r) => t + (r.punti ?? 0), 0);
    const conPunti = conta.every((r) => r.punti != null);
    // la riga principale: più presenze, a parità la senior e il livello più alto
    const base = giocate.length ? giocate : tutte;
    const principale = [...base].sort((a, b) => (b.presenze ?? 0) - (a.presenze ?? 0) || Number(b.senior) - Number(a.senior) || rangoGruppo(a.gruppo) - rangoGruppo(b.gruppo))[0]!;
    const gruppo = [...base].sort((a, b) => rangoGruppo(a.gruppo) - rangoGruppo(b.gruppo))[0]!.gruppo;
    return {
      stagione: st,
      media: presenze && conPunti ? Math.round((punti / presenze) * 10) / 10 : null,
      presenze,
      gruppo,
      senior: gruppo !== 'Giovanili',
      squadra: principale.squadra,
    };
  });
  const tappe: Tappa[] = [];
  for (const s of stagioni) {
    const ultima = tappe.at(-1);
    if (ultima && ultima.squadra === s.squadra) {
      ultima.a = s.stagione;
      ultima.stagioni += 1;
      ultima.presenze += s.presenze;
      if (!ultima.gruppi.includes(s.gruppo)) ultima.gruppi.push(s.gruppo);
    } else tappe.push({ squadra: s.squadra, da: s.stagione, a: s.stagione, stagioni: 1, presenze: s.presenze, gruppi: [s.gruppo] });
  }
  return { stagioni, tappe, massimo: Math.max(0, ...stagioni.map((s) => s.media ?? 0)) };
}

// ---------------------------------------------------------------- profilo sul girone

/** Partite minime a referto per il profilo: sotto, i valori cambiano troppo da una partita all'altra. */
export const MINIMO_PROFILO = 4;

export interface DatiProfilo {
  id: number;
  /** punti partita per partita (tabellini della stagione) */
  punti: readonly number[];
  /** quota di presenze 0–1 */
  quota: number | null;
  /** partite senior in carriera (stagione in corso compresa) */
  esperienza: number;
  /** media della stagione scorsa da senior (null se non c'è o con meno di MINIMO_PROFILO partite) */
  mediaPrima: number | null;
  minorenne: boolean;
}

export type ChiaveAsse = 'punti' | 'presenze' | 'regolarita' | 'esperienza' | 'crescita';

export interface Asse {
  chiave: ChiaveAsse;
  nome: string;
  /** valore grezzo e la sua forma leggibile */
  valore: number;
  testo: string;
  /** posizione nel girone, 0–100: quota di giocatori con un valore più basso (metà dei pari merito) */
  percentile: number;
  spiega: string;
}

export type Profilo = { assi: Asse[]; confronto: number } | { assi: null; motivo: string };

const mediaDi = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;

/** Regolarità: 1 / (1 + coefficiente di variazione). 1 = sempre gli stessi punti; null se la media è 0. */
export function regolarita(punti: readonly number[]): number | null {
  if (!punti.length) return null;
  const m = mediaDi(punti);
  if (m <= 0) return null;
  const sd = Math.sqrt(mediaDi(punti.map((x) => (x - m) ** 2)));
  return 1 / (1 + sd / m);
}

/** Percentile di `v` in `tutti` (0–100): più basso + metà dei pari, così il valore medio sta a 50. */
export function percentile(v: number, tutti: readonly number[]): number {
  if (!tutti.length) return 50;
  const sotto = tutti.filter((x) => x < v).length;
  const pari = tutti.filter((x) => x === v).length;
  return Math.round(((sotto + pari / 2) / tutti.length) * 100);
}

const virgola = (v: number, d = 1) => v.toFixed(d).replace('.', ',');

function valoriDi(g: DatiProfilo): Partial<Record<ChiaveAsse, number>> {
  const out: Partial<Record<ChiaveAsse, number>> = {};
  if (g.punti.length) out.punti = mediaDi(g.punti);
  if (g.quota != null) out.presenze = g.quota;
  const r = regolarita(g.punti);
  if (r != null) out.regolarita = r;
  out.esperienza = g.esperienza;
  if (g.mediaPrima != null && g.punti.length) out.crescita = mediaDi(g.punti) - g.mediaPrima;
  return out;
}

const NOMI: Record<ChiaveAsse, [string, (v: number) => string, string]> = {
  punti: ['Punti', (v) => `${virgola(v)} a partita`, 'media punti nelle partite a referto'],
  presenze: ['Presenze', (v) => `${Math.round(v * 100)}% delle partite`, 'quota di partite della squadra a referto'],
  regolarita: ['Regolarità', (v) => `${Math.round(v * 100)} su 100`, 'quanto poco cambiano i punti da una partita all\'altra'],
  esperienza: ['Esperienza', (v) => `${Math.round(v)} partite da senior`, 'partite senior in carriera su PlayBasket'],
  crescita: ['Crescita', (v) => `${v >= 0 ? '+' : '−'}${virgola(Math.abs(v))} rispetto alla stagione scorsa`, 'media di quest\'anno meno quella della stagione scorsa'],
};

/**
 * Profilo a 4–5 assi normalizzato sul girone: per ogni asse, la posizione tra i giocatori con almeno
 * MINIMO_PROFILO partite. Mai per i minorenni (nessun confronto tra ragazzi) e mai con troppe poche partite.
 */
export function profilo(io: DatiProfilo, girone: readonly DatiProfilo[], minimo = MINIMO_PROFILO): Profilo {
  if (io.minorenne) return { assi: null, motivo: 'minorenne' };
  if (io.punti.length < minimo) return { assi: null, motivo: `servono almeno ${minimo} partite a referto` };
  const base = girone.filter((g) => g.punti.length >= minimo);
  const tutti = base.map(valoriDi);
  const miei = valoriDi(io);
  const assi: Asse[] = [];
  for (const k of ['punti', 'presenze', 'regolarita', 'esperienza', 'crescita'] as const) {
    const v = miei[k];
    if (v == null) continue;
    const pop = tutti.map((t) => t[k]).filter((x): x is number => x != null);
    if (pop.length < 10) continue;
    const [nome, fmt, spiega] = NOMI[k];
    assi.push({ chiave: k, nome, valore: v, testo: fmt(v), percentile: percentile(v, pop), spiega });
  }
  if (assi.length < 4) return { assi: null, motivo: 'dati insufficienti per un profilo' };
  return { assi, confronto: base.length };
}

/** Vertici del poligono del profilo (centro 0,0, raggio r, primo asse in alto, senso orario). */
export function puntiRadar(valori: readonly number[], r: number): [number, number][] {
  return valori.map((v, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / valori.length;
    const k = (Math.min(100, Math.max(0, v)) / 100) * r;
    return [Math.round(Math.cos(a) * k * 100) / 100, Math.round(Math.sin(a) * k * 100) / 100];
  });
}

// ---------------------------------------------------------------- dettaglio del giocatore

export const ALTEZZA_FERRO = 305;

export type Dettaglio =
  | { tipo: 'altezza'; cm: number; mancano: number }
  | { tipo: 'serie'; lunghezza: number; da: number; a: number }
  | { tipo: 'migliore'; punti: number; giornata: number; avversaria: string; partita: string; volte: number };

/**
 * Il dettaglio che distingue il giocatore, in ordine: altezza (se c'è) contro il ferro; serie di almeno 3 partite
 * in doppia cifra; la partita migliore (con almeno 2 partite a referto). Per i minorenni solo l'altezza e la partita
 * migliore (fatti, senza serie da celebrare).
 */
export function dettaglio(cb: CodiceBarre, altezza: number | null, minorenne: boolean): Dettaglio | null {
  if (altezza && altezza > 120 && altezza < 240) return { tipo: 'altezza', cm: altezza, mancano: ALTEZZA_FERRO - altezza };
  if (!minorenne) {
    const s = serieMassima(cb.slot);
    if (s && s.lunghezza >= 3) return { tipo: 'serie', ...s };
  }
  const m = cb.slot.find((s) => s.migliore);
  if (m && cb.presenze >= 2) {
    return { tipo: 'migliore', punti: m.punti!, giornata: m.giornata, avversaria: m.avversaria, partita: m.id, volte: cb.slot.filter((s) => s.punti === m.punti).length };
  }
  return null;
}
