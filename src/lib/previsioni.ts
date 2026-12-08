/**
 * Previsioni statistiche per la pagina «Partita in corso»: punteggio atteso, incertezza, probabilità di vittoria,
 * chi segna di più e backtest. Tutto calcolato dai JSON del repository (in build o nel browser), niente salvato.
 *
 * Perché un modello così semplice: a inizio stagione ci sono poche decine di partite (circa 9 a squadra).
 * Modelli complessi (alberi, reti neurali) imparerebbero il rumore e non si potrebbero spiegare a un tifoso.
 * Qui c'è un modello lineare con regolarizzazione «ridge», cioè un rating di attacco e uno di difesa per squadra
 * tirati verso zero (= verso la media del girone) finché le partite non dicono abbastanza:
 *
 *   punti segnati da A contro B = media del girone + attacco(A) + difesa(B) ± metà del fattore campo [+ forma]
 *
 * L'incertezza viene dagli scarti del modello (deviazione standard dei residui, corretta per i gradi di libertà);
 * la probabilità di vittoria da una simulazione Monte Carlo con seme fisso, così lo stesso input dà sempre lo stesso numero.
 * Sono stime, non pronostici: la pagina di validazione mostra quanto sbagliano.
 */
import { DURATA_QUARTO, durataQuarto, minutiGiocati, type Rilevazione } from './partita-in-corso.ts';

/** Peso della regolarizzazione dei rating: quante «partite fittizie a zero» tirano ogni rating verso la media. Scelto a priori, non sul backtest. */
export const LAMBDA = 8;
/** Regolarizzazione del fattore campo (più debole: è un solo numero, stimato su tutte le partite). */
export const LAMBDA_CAMPO = 10;
/** Sotto queste partite giocate nel girone il modello non si stima. */
export const MIN_PARTITE = 6;
/** Simulazioni Monte Carlo: 10.000 danno probabilità stabili al punto percentuale. */
export const SIMULAZIONI = 10_000;
/** Seme fisso: stessa partita e stessi dati → stessi numeri, in build e nel browser. */
export const SEME = 20_262_027;
/** Quantili dell'intervallo mostrato (80%). */
export const INTERVALLO = [0.1, 0.9] as const;
/** Partite fittizie con cui la quota di punti di un giocatore viene tirata verso la quota tipica. */
export const K_QUOTA = 3;
/** Varianza dei punti di un giocatore in una partita ≈ 3,2 × la sua media (misurata sui tabellini del girone). */
export const VARIANZA_PER_PUNTO = 3.2;
/** Minuti fittizi di «ritmo previsto» con cui si mescola il ritmo reale durante la partita. */
export const MINUTI_PRIOR = 20;

export interface PartitaGiocata {
  id: string;
  data: string;
  casa: string;
  ospite: string;
  pt_casa: number;
  pt_ospite: number;
}

export interface Opzioni {
  lambda?: number;
  lambdaCampo?: number;
  /** quanto conta la forma recente (0 = non usata: con così pochi dati il backtest non migliora) */
  pesoForma?: number;
  /** partite recenti per la forma */
  partiteForma?: number;
}

export interface Modello {
  media: number;
  campo: number;
  attacco: Map<string, number>;
  difesa: Map<string, number>;
  /** residui (punti veri − punti attesi) di ogni squadra, in ordine di data: per la forma */
  residui: Map<string, { data: string; segnati: number; subiti: number }[]>;
  partitePerSquadra: Map<string, number>;
  sigma: number;
  rho: number;
  partite: number;
  pesoForma: number;
  partiteForma: number;
}

// ---------------------------------------------------------------- algebra minima

/** Risolve A·x = b (A quadrata) con eliminazione di Gauss e pivot parziale. Restituisce anche l'inversa. */
export function risolvi(A: number[][], b: number[]): { x: number[]; inversa: number[][] } {
  const n = A.length;
  const M = A.map((r, i) => [...r, b[i]!, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    if (Math.abs(piv) < 1e-12) throw new Error('Sistema singolare');
    for (let j = c; j < 2 * n + 1; j++) M[c]![j]! /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      if (f) for (let j = c; j < 2 * n + 1; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  return { x: M.map((r) => r[n]!), inversa: M.map((r) => r.slice(n + 1)) };
}

const somma = (a: number[]) => a.reduce((s, v) => s + v, 0);
const arrotonda1 = (v: number) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- stima del modello

/**
 * Stima rating di attacco e difesa e fattore campo con i minimi quadrati regolarizzati (ridge).
 * @param squadre tutte le squadre del girone (anche quelle senza partite: avranno rating 0 = media)
 * @returns null se le partite sono troppo poche
 */
export function stimaModello(partite: readonly PartitaGiocata[], squadre: readonly string[], opz: Opzioni = {}): Modello | null {
  if (partite.length < MIN_PARTITE) return null;
  const lambda = opz.lambda ?? LAMBDA;
  const lambdaCampo = opz.lambdaCampo ?? LAMBDA_CAMPO;
  const ix = new Map(squadre.map((s, i) => [s, i]));
  for (const p of partite) for (const s of [p.casa, p.ospite]) if (!ix.has(s)) ix.set(s, ix.size);
  const n = ix.size;
  const dim = 2 * n + 1;
  // due osservazioni per partita: punti della squadra di casa e punti degli ospiti
  const oss = partite.flatMap((p) => [
    { a: ix.get(p.casa)!, d: n + ix.get(p.ospite)!, c: 0.5, y: p.pt_casa, s: p.casa, o: p.ospite, data: p.data },
    { a: ix.get(p.ospite)!, d: n + ix.get(p.casa)!, c: -0.5, y: p.pt_ospite, s: p.ospite, o: p.casa, data: p.data },
  ]);
  const media = somma(oss.map((o) => o.y)) / oss.length;
  const A = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? (i === dim - 1 ? lambdaCampo : lambda) : 0)));
  const XtX = Array.from({ length: dim }, () => Array<number>(dim).fill(0));
  const b = Array<number>(dim).fill(0);
  for (const o of oss) {
    const idx = [o.a, o.d, dim - 1];
    const val = [1, 1, o.c];
    for (let i = 0; i < 3; i++) {
      b[idx[i]!]! += val[i]! * (o.y - media);
      for (let j = 0; j < 3; j++) {
        A[idx[i]!]![idx[j]!]! += val[i]! * val[j]!;
        XtX[idx[i]!]![idx[j]!]! += val[i]! * val[j]!;
      }
    }
  }
  const { x, inversa } = risolvi(A, b);
  // gradi di libertà effettivi del ridge: traccia di (X'X + Λ)⁻¹ X'X
  let gdl = 0;
  for (let i = 0; i < dim; i++) for (let k = 0; k < dim; k++) gdl += inversa[i]![k]! * XtX[k]![i]!;
  const attesoOss = (o: (typeof oss)[number]) => media + x[o.a]! + x[o.d]! + o.c * x[dim - 1]!;
  const res = oss.map((o) => o.y - attesoOss(o));
  const resto = oss.length - gdl;
  const sigma = resto > 1 ? Math.min(25, Math.max(6, Math.sqrt(somma(res.map((r) => r * r)) / resto))) : 12;
  // correlazione tra i residui delle due squadre nella stessa partita (ritmo comune): piccola, limitata a ±0,5
  let rho = 0;
  if (partite.length >= 10) {
    const rc = res.filter((_, i) => i % 2 === 0);
    const ro = res.filter((_, i) => i % 2 === 1);
    const cov = somma(rc.map((v, i) => v * ro[i]!));
    const den = Math.sqrt(somma(rc.map((v) => v * v)) * somma(ro.map((v) => v * v)));
    rho = den ? Math.max(-0.5, Math.min(0.5, cov / den)) : 0;
  }
  const attacco = new Map<string, number>();
  const difesa = new Map<string, number>();
  for (const [s, i] of ix) {
    attacco.set(s, x[i]!);
    difesa.set(s, x[n + i]!);
  }
  const residui = new Map<string, { data: string; segnati: number; subiti: number }[]>();
  const partitePerSquadra = new Map<string, number>(squadre.map((s) => [s, 0]));
  for (let k = 0; k < partite.length; k++) {
    const p = partite[k]!;
    const rCasa = res[2 * k]!;
    const rOsp = res[2 * k + 1]!;
    for (const [s, seg, sub] of [[p.casa, rCasa, rOsp], [p.ospite, rOsp, rCasa]] as const) {
      const l = residui.get(s) ?? [];
      l.push({ data: p.data, segnati: seg, subiti: sub });
      residui.set(s, l);
      partitePerSquadra.set(s, (partitePerSquadra.get(s) ?? 0) + 1);
    }
  }
  for (const l of residui.values()) l.sort((a, b) => a.data.localeCompare(b.data));
  return {
    media, campo: x[dim - 1]!, attacco, difesa, residui, partitePerSquadra, sigma, rho, partite: partite.length,
    pesoForma: opz.pesoForma ?? 0, partiteForma: opz.partiteForma ?? 3,
  };
}

// ---------------------------------------------------------------- previsione

export type ChiaveFattore = 'media' | 'attacco' | 'difesa' | 'campo' | 'forma';

export interface Fattore {
  chiave: ChiaveFattore;
  punti: number;
}

export interface AttesoSquadra {
  squadra: string;
  atteso: number;
  /** contributi in punti, la cui somma è il punteggio atteso */
  fattori: Fattore[];
}

export interface Previsione {
  casa: AttesoSquadra;
  ospite: AttesoSquadra;
  sigma: number;
  rho: number;
  /** partite del girone usate per la stima */
  partite: number;
}

const forma = (m: Modello, s: string, campo: 'segnati' | 'subiti') => {
  const l = (m.residui.get(s) ?? []).slice(-m.partiteForma);
  return l.length ? somma(l.map((r) => r[campo])) / l.length : 0;
};

function attesoPer(m: Modello, s: string, avv: string, segnoCampo: 1 | -1): AttesoSquadra {
  const fattori: Fattore[] = [
    { chiave: 'media', punti: m.media },
    { chiave: 'attacco', punti: m.attacco.get(s) ?? 0 },
    { chiave: 'difesa', punti: m.difesa.get(avv) ?? 0 },
    { chiave: 'campo', punti: (segnoCampo * m.campo) / 2 },
    { chiave: 'forma', punti: m.pesoForma * ((forma(m, s, 'segnati') + forma(m, avv, 'subiti')) / 2) },
  ];
  return { squadra: s, atteso: somma(fattori.map((f) => f.punti)), fattori };
}

/** Punteggio atteso di una partita, con i fattori che lo compongono. */
export function prevedi(m: Modello, casa: string, ospite: string): Previsione {
  return { casa: attesoPer(m, casa, ospite, 1), ospite: attesoPer(m, ospite, casa, -1), sigma: m.sigma, rho: m.rho, partite: m.partite };
}

// ---------------------------------------------------------------- Monte Carlo

/** Generatore pseudo-casuale riproducibile (mulberry32). */
export function generatore(seme: number): () => number {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coppia di normali standard indipendenti (Box-Muller). */
export function normali(rnd: () => number): [number, number] {
  const u = Math.max(rnd(), 1e-12);
  const v = rnd();
  const r = Math.sqrt(-2 * Math.log(u));
  return [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v)];
}

const quantile = (ordinati: number[], q: number) => ordinati[Math.min(ordinati.length - 1, Math.max(0, Math.floor(q * ordinati.length)))]!;

export interface Simulazione {
  /** probabilità che vinca la prima squadra (i pareggi ai 40' valgono metà: si va al supplementare) */
  prob: number;
  intervallo: { a: [number, number]; b: [number, number] };
  /** punteggi simulati della prima squadra, per «chi segna di più» */
  campioniA: number[];
}

/**
 * Simula il finale: punti di A e B da una normale bivariata (correlazione rho), arrotondati all'intero.
 * @param baseA, baseB punti già segnati (0 prima della partita), che si sommano ai simulati
 */
export function simula(
  attesoA: number, attesoB: number, sigma: number, rho: number,
  { n = SIMULAZIONI, seme = SEME, baseA = 0, baseB = 0 }: { n?: number; seme?: number; baseA?: number; baseB?: number } = {},
): Simulazione {
  const rnd = generatore(seme);
  const k = Math.sqrt(1 - rho * rho);
  const as: number[] = [];
  const bs: number[] = [];
  let vinte = 0;
  for (let i = 0; i < n; i++) {
    const [z1, z2] = normali(rnd);
    const a = baseA + Math.max(0, Math.round(attesoA - baseA + sigma * z1));
    const b = baseB + Math.max(0, Math.round(attesoB - baseB + sigma * (rho * z1 + k * z2)));
    vinte += a > b ? 1 : a === b ? 0.5 : 0;
    as.push(a);
    bs.push(b);
  }
  const sa = [...as].sort((x, y) => x - y);
  const sb = [...bs].sort((x, y) => x - y);
  return {
    prob: vinte / n,
    intervallo: { a: [quantile(sa, INTERVALLO[0]), quantile(sa, INTERVALLO[1])], b: [quantile(sb, INTERVALLO[0]), quantile(sb, INTERVALLO[1])] },
    campioniA: as,
  };
}

// ---------------------------------------------------------------- durante la partita

export interface StimaInCorso {
  /** punteggio finale atteso */
  noi: number;
  loro: number;
  /** quanto conta il ritmo reale nella stima dei punti che mancano (0–1) */
  pesoRitmo: number;
  /** minuti che mancano alla fine della frazione in corso (40' o supplementare) */
  minutiRestanti: number;
  /** deviazione standard dei punti che mancano */
  sigma: number;
}

/**
 * Aggiorna la stima con un punteggio letto durante la partita.
 * Punti che mancano = minuti restanti × ritmo, dove il ritmo mescola quello previsto prima della palla a due
 * e quello reale, con peso del reale = minuti giocati / (minuti giocati + 20). L'incertezza cala con i minuti che restano.
 */
export function stimaInCorso(pre: { noi: number; loro: number; sigma: number }, r: Rilevazione): StimaInCorso {
  const giocati = minutiGiocati(r.quarto, r.minuto);
  const fine = r.quarto <= 4 ? 4 * DURATA_QUARTO : minutiGiocati(r.quarto, durataQuarto(r.quarto));
  const minutiRestanti = Math.max(0, fine - giocati);
  const pesoRitmo = giocati / (giocati + MINUTI_PRIOR);
  const ritmo = (preFinale: number, fatti: number) => (1 - pesoRitmo) * (preFinale / (4 * DURATA_QUARTO)) + (giocati ? pesoRitmo * (fatti / giocati) : 0);
  return {
    noi: r.noi + ritmo(pre.noi, r.noi) * minutiRestanti,
    loro: r.loro + ritmo(pre.loro, r.loro) * minutiRestanti,
    pesoRitmo,
    minutiRestanti,
    sigma: pre.sigma * Math.sqrt(minutiRestanti / (4 * DURATA_QUARTO)),
  };
}

// ---------------------------------------------------------------- chi segna di più

export interface StoricoGiocatore {
  id: string;
  nome: string;
  /** per ogni partita giocata quest'anno: punti suoi e punti della squadra */
  partite: { punti: number; squadra: number }[];
}

export interface MarcatorePrevisto {
  id: string;
  nome: string;
  partite: number;
  /** quota dei punti di squadra, regolarizzata */
  quota: number;
  /** probabilità di essere a referto (presenze + 1) / (partite di squadra + 2) */
  presenza: number;
  /** punti attesi se gioca */
  attesi: number;
  /** probabilità di essere il miglior marcatore della squadra (pari merito divisi) */
  prob: number;
}

/**
 * Probabilità di essere il miglior marcatore della squadra.
 * Quota = (punti + K·quota tipica·punti di squadra medi) / (punti di squadra nelle sue partite + K·punti di squadra medi):
 * con 1-2 partite pesa soprattutto la quota tipica, con 10 partite soprattutto la sua.
 * Per ogni punteggio di squadra simulato: chi è a referto (probabilità = presenza) segna una normale con media quota × punteggio
 * e varianza 3,2 × media, troncata a zero.
 */
export function marcatoriPrevisti(
  giocatori: readonly StoricoGiocatore[], partiteSquadra: number, campioniSquadra: readonly number[],
  { quotaTipica = 1 / 11, seme = SEME + 1 }: { quotaTipica?: number; seme?: number } = {},
): MarcatorePrevisto[] {
  const conPartite = giocatori.filter((g) => g.partite.length > 0);
  if (!conPartite.length || !campioniSquadra.length) return [];
  const tutte = conPartite.flatMap((g) => g.partite.map((p) => p.squadra));
  const mediaSquadra = somma(tutte) / tutte.length;
  const base = conPartite.map((g) => {
    const pt = somma(g.partite.map((p) => p.punti));
    const sq = somma(g.partite.map((p) => p.squadra));
    const quota = (pt + K_QUOTA * quotaTipica * mediaSquadra) / (sq + K_QUOTA * mediaSquadra);
    const presenza = Math.min(1, (g.partite.length + 1) / (Math.max(partiteSquadra, g.partite.length) + 2));
    return { id: g.id, nome: g.nome, partite: g.partite.length, quota, presenza };
  });
  const mediaSim = somma([...campioniSquadra]) / campioniSquadra.length;
  const rnd = generatore(seme);
  const vittorie = Array<number>(base.length).fill(0);
  for (const tot of campioniSquadra) {
    let migliore = -1;
    let chi: number[] = [];
    for (let i = 0; i < base.length; i++) {
      const g = base[i]!;
      const gioca = rnd() < g.presenza;
      const [z] = normali(rnd);
      if (!gioca) continue;
      const mu = g.quota * tot;
      const pt = Math.max(0, Math.round(mu + Math.sqrt(VARIANZA_PER_PUNTO * Math.max(mu, 1)) * z));
      if (pt > migliore) { migliore = pt; chi = [i]; } else if (pt === migliore) chi.push(i);
    }
    for (const i of chi) vittorie[i]! += 1 / chi.length;
  }
  return base
    .map((g, i) => ({ ...g, attesi: arrotonda1(g.quota * mediaSim), prob: vittorie[i]! / campioniSquadra.length }))
    .sort((a, b) => b.prob - a.prob || b.attesi - a.attesi || a.nome.localeCompare(b.nome, 'it'));
}

// ---------------------------------------------------------------- backtest

export interface ErroriMetodo {
  /** errore medio assoluto sul totale dei punti della partita */
  totale: number;
  /** errore medio assoluto sullo scarto (casa − ospiti) */
  margine: number;
  /** quota di partite con il vincitore giusto */
  vincitore: number;
}

export interface Backtest {
  partite: number;
  modello: ErroriMetodo & {
    /** quota di punteggi di squadra dentro l'intervallo all'80% */
    copertura: number;
  };
  /** baseline 1: ogni squadra segna la media del girone; vince chi gioca in casa */
  girone: ErroriMetodo;
  /** baseline 2: media tra punti fatti da una squadra e subiti dall'altra (la vecchia «stima sulle medie») */
  squadre: ErroriMetodo;
  righe: { id: string; casa: string; ospite: string; vero: [number, number]; modello: [number, number]; squadre: [number, number] }[];
}

const Z80 = 1.2816;

/**
 * Backtest «lascia fuori una partita»: per ogni partita giocata si stima tutto senza quella partita e si confronta col risultato vero.
 * Usa anche le partite giocate dopo: è il modo standard di misurare l'errore con pochi dati, ma è un po' ottimista
 * rispetto a una vera previsione fatta il giorno prima.
 */
export function backtest(partite: readonly PartitaGiocata[], squadre: readonly string[], opz: Opzioni = {}): Backtest | null {
  if (partite.length < MIN_PARTITE + 1) return null;
  const mod: [number, number][] = [];
  const sqd: [number, number][] = [];
  const gir: [number, number][] = [];
  let dentro = 0;
  for (let i = 0; i < partite.length; i++) {
    const p = partite[i]!;
    const altre = partite.filter((_, j) => j !== i);
    const m = stimaModello(altre, squadre, opz)!;
    const pr = prevedi(m, p.casa, p.ospite);
    mod.push([pr.casa.atteso, pr.ospite.atteso]);
    for (const [att, vero] of [[pr.casa.atteso, p.pt_casa], [pr.ospite.atteso, p.pt_ospite]] as const) if (Math.abs(vero - att) <= Z80 * m.sigma) dentro++;
    gir.push([m.media, m.media]);
    const medie = (s: string) => {
      const f: number[] = [];
      const c: number[] = [];
      for (const q of altre) {
        if (q.casa === s) { f.push(q.pt_casa); c.push(q.pt_ospite); }
        if (q.ospite === s) { f.push(q.pt_ospite); c.push(q.pt_casa); }
      }
      return { fatti: f.length ? somma(f) / f.length : m.media, subiti: c.length ? somma(c) / c.length : m.media };
    };
    const mc = medie(p.casa);
    const mo = medie(p.ospite);
    sqd.push([(mc.fatti + mo.subiti) / 2, (mo.fatti + mc.subiti) / 2]);
  }
  const errori = (stime: [number, number][], casaVinceSePari: boolean): ErroriMetodo => {
    const n = partite.length;
    let t = 0, mg = 0, ok = 0;
    stime.forEach(([c, o], i) => {
      const p = partite[i]!;
      t += Math.abs(c + o - p.pt_casa - p.pt_ospite);
      mg += Math.abs(c - o - (p.pt_casa - p.pt_ospite));
      const prevCasa = c > o || (c === o && casaVinceSePari);
      if (prevCasa === p.pt_casa > p.pt_ospite) ok++;
    });
    return { totale: arrotonda1(t / n), margine: arrotonda1(mg / n), vincitore: ok / n };
  };
  const r1 = (x: [number, number]): [number, number] => [arrotonda1(x[0]), arrotonda1(x[1])];
  return {
    partite: partite.length,
    modello: { ...errori(mod, true), copertura: dentro / (2 * partite.length) },
    girone: errori(gir, true),
    squadre: errori(sqd, true),
    righe: partite.map((p, i) => ({ id: p.id, casa: p.casa, ospite: p.ospite, vero: [p.pt_casa, p.pt_ospite], modello: r1(mod[i]!), squadre: r1(sqd[i]!) })),
  };
}

/** Il modello batte una baseline se sbaglia meno sia sul totale sia sul margine e indovina almeno altrettanti vincitori. */
export const batte = (m: ErroriMetodo, b: ErroriMetodo): boolean => m.totale < b.totale && m.margine < b.margine && m.vincitore >= b.vincitore;
