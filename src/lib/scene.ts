/**
 * Le scene animate della home («highlight»): schiacciata, tiro da tre, stoppata, alley-oop, tap a rimbalzo.
 *
 * Ogni scena è fatta di attori (figure, palloni, ferro, retina, effetti) e ogni attore ha delle tracce nel tempo
 * (t da 0 a 1 sulla durata della scena): posizione x e y, rotazione r, scala sx/sy, opacità o, pose della figura.
 * Da questi dati:
 * - in build si disegna il fermo immagine (attributi SVG transform/opacity: niente attributi style),
 *   che è quello che si vede senza JavaScript o con «riduci movimento»;
 * - nel browser (src/client/sequenza.ts) si costruiscono le Web Animations, solo su transform e opacity.
 *
 * Campo: viewBox 0 0 320 150, parquet a y = 142, ferro centrato in (266, 44) con raggio 16, tabellone a x = 283.
 * Le figure sono sagome generiche (src/lib/sagome.ts).
 */
import type { NomePosa } from './sagome.ts';

export const ANDAMENTI = {
  lin: 'linear',
  /** salita di una parabola: rallenta verso il punto più alto */
  su: 'cubic-bezier(0.33, 0.66, 0.66, 1)',
  /** discesa di una parabola: accelera */
  giu: 'cubic-bezier(0.33, 0, 0.66, 0.34)',
  out: 'cubic-bezier(0, 0, 0.6, 1)',
  in: 'cubic-bezier(0.4, 0, 1, 1)',
  morbido: 'ease-in-out',
  stacco: 'cubic-bezier(0.2, 0.7, 0.4, 1)',
  cade: 'cubic-bezier(0.5, 0, 1, 1)',
  onda: 'cubic-bezier(0.1, 0.6, 0.3, 1)',
  molla: 'cubic-bezier(0.3, 1.6, 0.5, 1)',
} as const;
export type Andamento = keyof typeof ANDAMENTI;

/** [t, valore, andamento del tratto che parte da qui] */
export type Chiave = readonly [number, number, Andamento?];
/** un numero fisso oppure una serie di chiavi in ordine di tempo */
export type Traccia = number | readonly Chiave[];
export type TipoAttore = 'atleta' | 'palla' | 'ferro' | 'rete' | 'onda' | 'lampo' | 'polvere' | 'scritta';

export interface Attore {
  id: string;
  tipo: TipoAttore;
  x: Traccia;
  y: Traccia;
  r?: Traccia;
  sx?: Traccia;
  sy?: Traccia;
  o?: Traccia;
  /** −1: la figura guarda a sinistra */
  verso?: 1 | -1;
  colore?: 'scuro' | 'rosso' | 'tenue';
  /** pose della figura: [t d'inizio, posa]; la prima parte da 0 */
  pose?: readonly (readonly [number, NomePosa])[];
  testo?: string;
}

export interface Scena {
  id: string;
  titolo: string;
  /** frase per la didascalia e per i lettori di schermo */
  descrizione: string;
  /** millisecondi */
  durata: number;
  /** istante (0–1) del fermo immagine */
  fermo: number;
  attori: Attore[];
}

/** Gli effetti (onda d'urto, lampo, polvere) non compaiono nel fermo immagine. */
export const EFFETTI: readonly TipoAttore[] = ['onda', 'lampo', 'polvere'];
/** Distanza tra due chiavi di un cambio secco (pose). */
export const SCATTO = 0.001;

// ---------------------------------------------------------------- calcoli sulle tracce

/** Chiavi complete, da t = 0 a t = 1 (il primo e l'ultimo valore si estendono ai bordi). */
export function chiaviComplete(tr: Traccia): Chiave[] {
  if (typeof tr === 'number') return [[0, tr], [1, tr]];
  if (!tr.length) throw new Error('traccia vuota');
  const k = [...tr];
  if (k[0]![0] > 0) k.unshift([0, k[0]![1]]);
  if (k.at(-1)![0] < 1) k.push([1, k.at(-1)![1]]);
  return k;
}

/** Valore di una traccia all'istante t (interpolazione lineare: serve per il fermo immagine). */
export function valoreA(tr: Traccia, t: number): number {
  const k = chiaviComplete(tr);
  if (t <= 0) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [t1, v1] = k[i]!;
    if (t <= t1) {
      const [t0, v0] = k[i - 1]!;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return k.at(-1)![1];
}

/** La posa attiva all'istante t. */
export function posaA(pose: NonNullable<Attore['pose']>, t: number): NomePosa {
  let attiva = pose[0]![1];
  for (const [inizio, nome] of pose) if (t >= inizio) attiva = nome;
  return attiva;
}

/** Opacità di una posa nel tempo come traccia a gradini (1 quando è attiva, 0 altrimenti). */
export function tracciaPosa(pose: NonNullable<Attore['pose']>, nome: NomePosa): Chiave[] {
  const out: Chiave[] = [[0, pose[0]![1] === nome ? 1 : 0]];
  for (let i = 1; i < pose.length; i++) {
    const [t, n] = pose[i]!;
    const prima = pose[i - 1]![1] === nome ? 1 : 0;
    const dopo = n === nome ? 1 : 0;
    if (prima === dopo) continue;
    out.push([t - SCATTO, prima], [t, dopo]);
  }
  return out;
}

export interface Fotogramma {
  offset: number;
  easing?: string;
  transform?: string;
  opacity?: number;
}

/** Fotogrammi per le Web Animations di una traccia, con il valore scritto da `scrivi`. */
export function fotogrammi(tr: Traccia, scrivi: (v: number) => Omit<Fotogramma, 'offset' | 'easing'>): Fotogramma[] {
  return chiaviComplete(tr).map(([t, v, e]) => ({ offset: t, ...(e ? { easing: ANDAMENTI[e] } : {}), ...scrivi(v) }));
}

/** Tempi in cui cambia almeno una delle tracce (per comporre rotazione e scala in un solo transform). */
export function tempiComuni(...tracce: Traccia[]): number[] {
  const tempi = new Set<number>();
  for (const tr of tracce) for (const [t] of chiaviComplete(tr)) tempi.add(t);
  return [...tempi].sort((a, b) => a - b);
}

/** Andamento della chiave che parte all'istante t in una delle tracce (la prima che ne ha uno). */
function andamentoA(t: number, ...tracce: Traccia[]): Andamento | undefined {
  for (const tr of tracce) {
    if (typeof tr === 'number') continue;
    const k = tr.find((c) => c[0] === t && c[2]);
    if (k) return k[2];
  }
  return undefined;
}

/** Trasformazione della «forma» (rotazione, scala, verso) per il CSS e per l'attributo SVG. */
export function forma(a: Attore, t: number): { css: string; svg: string } {
  const r = valoreA(a.r ?? 0, t);
  const sx = valoreA(a.sx ?? 1, t) * (a.verso ?? 1);
  const sy = valoreA(a.sy ?? 1, t);
  const n = (v: number) => Math.round(v * 1000) / 1000;
  return { css: `rotate(${n(r)}deg) scale(${n(sx)}, ${n(sy)})`, svg: `rotate(${n(r)}) scale(${n(sx)} ${n(sy)})` };
}

/** Fotogrammi della forma: rotazione e scala insieme, sui tempi di tutte e tre le tracce. */
export function fotogrammiForma(a: Attore): Fotogramma[] {
  const tracce = [a.r ?? 0, a.sx ?? 1, a.sy ?? 1];
  return tempiComuni(...tracce).map((t) => {
    const e = andamentoA(t, ...tracce);
    return { offset: t, ...(e ? { easing: ANDAMENTI[e] } : {}), transform: forma(a, t).css };
  });
}

/** Stato del fermo immagine di un attore. */
export function fermoAttore(a: Attore, t: number) {
  return {
    x: valoreA(a.x, t),
    y: valoreA(a.y, t),
    forma: forma(a, t).svg,
    o: EFFETTI.includes(a.tipo) ? 0 : valoreA(a.o ?? 1, t),
    posa: a.pose ? posaA(a.pose, t) : null,
  };
}

// ---------------------------------------------------------------- pezzi ricorrenti

const FERRO_X = 283;
const FERRO_Y = 44;
/** ferro fermo o che vibra (rotazione attorno all'attacco al tabellone) */
const ferro = (r: Traccia = 0): Attore => ({ id: 'ferro', tipo: 'ferro', x: FERRO_X, y: FERRO_Y, r });
/** retina appesa al ferro (coordinate relative al ferro) */
const rete = (sx: Traccia = 1, sy: Traccia = 1): Attore => ({ id: 'rete', tipo: 'rete', x: -17, y: 0, sx, sy });
const vibra = (t: number, forza = 1): Chiave[] =>
  [[t - SCATTO, 0], [t + 0.02, 7 * forza], [t + 0.05, -4 * forza], [t + 0.08, 2.5 * forza], [t + 0.11, -1.2 * forza], [t + 0.14, 0.5 * forza], [t + 0.18, 0]];
const ciuff = (t: number): { sx: Chiave[]; sy: Chiave[] } => ({
  sx: [[t - SCATTO, 1], [t + 0.05, 0.82], [t + 0.11, 1.06], [t + 0.17, 0.97], [t + 0.23, 1]],
  sy: [[t - SCATTO, 1], [t + 0.05, 1.32], [t + 0.11, 0.9], [t + 0.17, 1.05], [t + 0.23, 1]],
});
const onda = (id: string, x: number, y: number, t: number, fine = 0.2): Attore => ({
  id, tipo: 'onda', x, y, sx: [[t, 0.3, 'onda'], [t + fine, 3.3]], sy: [[t, 0.3, 'onda'], [t + fine, 3.3]],
  o: [[t - SCATTO, 0], [t + 0.01, 0.9], [t + fine, 0]],
});
const polvere = (x: number, t: number): Attore => ({
  id: 'polvere', tipo: 'polvere', x, y: 141, sx: [[t, 0.3], [t + 0.14, 2.2]], sy: [[t, 0.3], [t + 0.14, 1.4]],
  o: [[t - SCATTO, 0], [t + 0.02, 0.8], [t + 0.14, 0]],
});
const scritta = (testo: string, x: number, y: number, t: number): Attore => ({
  id: 'scritta', tipo: 'scritta', testo, x, y, r: -6,
  sx: [[t, 0.4, 'molla'], [t + 0.08, 1]], sy: [[t, 0.4, 'molla'], [t + 0.08, 1]], o: [[t - SCATTO, 0], [t + 0.04, 1]],
});
/** pallone libero: compare all'istante `da` (prima è in mano a qualcuno) */
const palla = (id: string, da: number, x: Chiave[], y: Chiave[], fino?: number): Attore => ({
  id, tipo: 'palla', x, y,
  r: [[da, -120], [1, 300]],
  o: fino != null ? [[da - SCATTO, 0], [da, 1], [fino - SCATTO, 1], [fino, 0]] : [[da - SCATTO, 0], [da, 1]],
});
/** rincorsa a velocità costante con un leggero molleggio, da x0 a x1 tra 0 e `fine` */
function rincorsa(x0: number, x1: number, fine: number): { x: Chiave[]; y: Chiave[] } {
  const passi = 4;
  const x: Chiave[] = [];
  const y: Chiave[] = [];
  for (let i = 0; i <= passi; i++) {
    const t = (fine * i) / passi;
    x.push([t, x0 + ((x1 - x0) * i) / passi, 'lin']);
    y.push([t, i % 2 ? 139.5 : 142, 'lin']);
  }
  return { x, y };
}
/** pose di corsa alternate (circa tre cambi al secondo), poi le altre */
function corsa(fine: number, a: NomePosa, b: NomePosa): [number, NomePosa][] {
  return [[0, a], [fine / 3, b], [(2 * fine) / 3, a]];
}

// ---------------------------------------------------------------- le scene

const schiacciata: Scena = (() => {
  const r = rincorsa(-30, 172, 0.34);
  return {
    id: 'schiacciata', titolo: 'Schiacciata', durata: 2800, fermo: 0.6,
    descrizione: 'Rincorsa, stacco e palla schiacciata nel canestro: il ferro vibra.',
    attori: [
      { id: 'lampo', tipo: 'lampo', x: 266, y: 44, o: [[0.569, 0], [0.59, 0.28], [0.7, 0]] },
      polvere(178, 0.39),
      ferro(vibra(0.57)),
      {
        id: 'atleta', tipo: 'atleta', colore: 'scuro',
        x: [...r.x.slice(0, -1), [0.34, 172, 'out'], [0.38, 176, 'in'], [0.4, 178, 'stacco'], [0.55, 243, 'in'], [0.57, 244, 'out'], [0.75, 244, 'cade'], [0.86, 238, 'out']],
        y: [...r.y.slice(0, -1), [0.34, 142, 'out'], [0.38, 144, 'in'], [0.4, 142, 'stacco'], [0.55, 110, 'in'], [0.57, 117, 'out'], [0.62, 120, 'morbido'], [0.68, 116, 'morbido'], [0.75, 117, 'cade'], [0.86, 142, 'out'], [0.9, 144, 'morbido'], [1, 142]],
        pose: [...corsa(0.34, 'corsa-a', 'corsa-b'), [0.341, 'carica'], [0.4, 'volo'], [0.57, 'appeso'], [0.86, 'atterra']],
      },
      palla('palla', 0.57,
        [[0.57, 266, 'in'], [0.68, 262, 'out'], [0.76, 250, 'in'], [0.84, 238, 'out'], [0.89, 230, 'in'], [0.94, 224, 'out'], [1, 214]],
        [[0.57, 40, 'in'], [0.68, 136, 'out'], [0.76, 112, 'giu'], [0.84, 136, 'out'], [0.89, 127, 'giu'], [0.94, 136, 'out'], [1, 136]]),
      rete(ciuff(0.57).sx, ciuff(0.57).sy),
      onda('onda', 266, 44, 0.57),
      onda('onda-2', 266, 44, 0.61),
    ],
  };
})();

const tripla: Scena = {
  id: 'tripla', titolo: 'Tiro da tre', durata: 2800, fermo: 0.66,
  descrizione: 'Tiro in sospensione da lontano: la palla disegna l\'arco ed entra senza toccare il ferro.',
  attori: [
    ferro(),
    {
      id: 'tiratore', tipo: 'atleta', colore: 'scuro', x: 70,
      y: [[0, 142], [0.16, 142, 'out'], [0.18, 144, 'stacco'], [0.3, 128, 'giu'], [0.42, 142, 'out'], [0.46, 143, 'morbido'], [0.5, 142]],
      pose: [[0, 'tiro'], [0.3, 'rilascio']],
    },
    palla('palla', 0.3,
      [[0.3, 78, 'lin'], [0.62, 266], [0.7, 266], [0.78, 262, 'out'], [0.85, 256], [0.92, 250], [1, 240]],
      [[0.3, 55, 'su'], [0.46, 6, 'giu'], [0.62, 40, 'giu'], [0.7, 72, 'giu'], [0.78, 136, 'out'], [0.85, 118, 'giu'], [0.92, 136, 'out'], [1, 136]]),
    rete(ciuff(0.62).sx, ciuff(0.62).sy),
    scritta('Da tre!', 172, 104, 0.64),
  ],
};

const stoppata: Scena = (() => {
  const r = rincorsa(-30, 150, 0.3);
  return {
    id: 'stoppata', titolo: 'Stoppata', durata: 2800, fermo: 0.56,
    descrizione: 'L\'attacco vola verso il ferro, la difesa salta più in alto e respinge la palla.',
    attori: [
      ferro(),
      polvere(155, 0.36),
      {
        id: 'attacco', tipo: 'atleta', colore: 'scuro',
        x: [...r.x.slice(0, -1), [0.3, 150, 'out'], [0.33, 153, 'in'], [0.36, 155, 'stacco'], [0.52, 205, 'cade'], [0.68, 198, 'out']],
        y: [...r.y.slice(0, -1), [0.3, 142, 'out'], [0.33, 144, 'in'], [0.36, 142, 'stacco'], [0.52, 108, 'cade'], [0.68, 142, 'out'], [0.72, 144, 'morbido'], [0.76, 142]],
        pose: [...corsa(0.3, 'corsa-a', 'corsa-b'), [0.3, 'carica'], [0.36, 'volo'], [0.52, 'volo-vuoto'], [0.67, 'atterra']],
      },
      {
        id: 'difesa', tipo: 'atleta', colore: 'rosso', verso: -1,
        x: [[0, 262], [0.38, 262, 'stacco'], [0.52, 244, 'cade'], [0.68, 258, 'out']],
        y: [[0, 142], [0.34, 142, 'in'], [0.38, 145, 'stacco'], [0.52, 108, 'cade'], [0.68, 142, 'out'], [0.72, 144, 'morbido'], [0.76, 142]],
        pose: [[0, 'difesa'], [0.34, 'atterra'], [0.38, 'muro'], [0.67, 'atterra']],
      },
      palla('palla', 0.52,
        [[0.52, 224, 'out'], [0.78, 120, 'out'], [0.86, 100], [0.93, 88], [1, 76]],
        [[0.52, 27, 'su'], [0.58, 12, 'giu'], [0.78, 136, 'out'], [0.86, 114, 'giu'], [0.93, 136, 'out'], [1, 136]]),
      rete(),
      onda('onda', 229, 27, 0.52, 0.18),
      scritta('Muro!', 150, 70, 0.55),
    ],
  };
})();

const alleyOop: Scena = (() => {
  const r = rincorsa(-40, 172, 0.38);
  return {
    id: 'alley-oop', titolo: 'Alley-oop', durata: 3000, fermo: 0.62,
    descrizione: 'Passaggio alto verso il ferro: chi taglia lo prende in volo e lo schiaccia.',
    attori: [
      { id: 'lampo', tipo: 'lampo', x: 266, y: 44, o: [[0.659, 0], [0.68, 0.24], [0.78, 0]] },
      polvere(178, 0.42),
      ferro(vibra(0.66, 0.85)),
      { id: 'passatore', tipo: 'atleta', colore: 'tenue', x: 58, y: 142, pose: [[0, 'tiro'], [0.24, 'passaggio']] },
      {
        id: 'taglio', tipo: 'atleta', colore: 'scuro',
        x: [...r.x.slice(0, -1), [0.38, 172, 'out'], [0.4, 175, 'in'], [0.42, 178, 'stacco'], [0.58, 243, 'morbido'], [0.66, 244, 'out'], [0.76, 244, 'cade'], [0.86, 238, 'out']],
        y: [...r.y.slice(0, -1), [0.38, 142, 'out'], [0.4, 144, 'in'], [0.42, 142, 'stacco'], [0.58, 110, 'morbido'], [0.66, 117, 'out'], [0.7, 120, 'morbido'], [0.76, 117, 'cade'], [0.86, 142, 'out'], [0.9, 144, 'morbido'], [1, 142]],
        pose: [...corsa(0.38, 'scatto-a', 'scatto-b'), [0.38, 'atterra'], [0.42, 'volo-vuoto'], [0.58, 'volo'], [0.66, 'appeso'], [0.86, 'atterra']],
      },
      palla('lob', 0.24, [[0.24, 66, 'lin'], [0.58, 262]], [[0.24, 69, 'su'], [0.42, 8, 'giu'], [0.58, 30]], 0.58),
      palla('palla', 0.66,
        [[0.66, 266, 'in'], [0.76, 262, 'out'], [0.83, 252, 'in'], [0.9, 242, 'out'], [0.95, 236], [1, 228]],
        [[0.66, 40, 'in'], [0.76, 136, 'out'], [0.83, 114, 'giu'], [0.9, 136, 'out'], [0.95, 130, 'giu'], [1, 136]]),
      rete(ciuff(0.66).sx, ciuff(0.66).sy),
      onda('onda', 266, 44, 0.66, 0.18),
      scritta('Alley-oop!', 150, 104, 0.68),
    ],
  };
})();

const tapIn: Scena = {
  id: 'tap-in', titolo: 'Tap a rimbalzo', durata: 3000, fermo: 0.7,
  descrizione: 'Il tiro sbatte sul ferro, un compagno salta e la rimette dentro con la punta delle dita.',
  attori: [
    ferro([...vibra(0.45, 0.45), [0.74, 0], [0.76, 2.5], [0.8, -1], [0.84, 0]]),
    {
      id: 'tiratore', tipo: 'atleta', colore: 'tenue', x: 110,
      y: [[0, 142], [0.1, 142, 'out'], [0.12, 144, 'stacco'], [0.2, 130, 'giu'], [0.3, 142]],
      pose: [[0, 'tiro'], [0.2, 'rilascio']],
    },
    {
      id: 'rimbalzo', tipo: 'atleta', colore: 'scuro',
      x: [[0, 205], [0.52, 205, 'stacco'], [0.68, 242, 'cade'], [0.84, 246, 'out']],
      y: [[0, 142], [0.48, 142, 'in'], [0.52, 145, 'stacco'], [0.68, 110, 'cade'], [0.84, 142, 'out'], [0.88, 144, 'morbido'], [0.92, 142]],
      pose: [[0, 'atterra'], [0.52, 'tap'], [0.84, 'atterra']],
    },
    palla('palla', 0.2,
      [[0.2, 118, 'lin'], [0.45, 246, 'out'], [0.58, 256, 'in'], [0.7, 262, 'lin'], [0.74, 266], [0.8, 266], [0.88, 262, 'out'], [0.94, 258], [1, 256]],
      [[0.2, 57, 'su'], [0.33, 6, 'giu'], [0.45, 36, 'su'], [0.58, 8, 'giu'], [0.7, 28, 'lin'], [0.74, 40, 'giu'], [0.8, 72, 'giu'], [0.88, 136, 'out'], [0.94, 122, 'giu'], [1, 136]]),
    rete(ciuff(0.74).sx, ciuff(0.74).sy),
    scritta('Tap-in!', 160, 100, 0.76),
  ],
};

export const SCENE: readonly Scena[] = [schiacciata, tripla, stoppata, alleyOop, tapIn];
