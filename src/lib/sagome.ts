/**
 * Sagome delle figure delle scene animate (src/lib/scene.ts). Figure geometriche ORIGINALI e generiche:
 * testa tonda senza volto, busto e arti a tratto pieno, nessuna maglia, nessun numero, nessun nome.
 * Coordinate locali: piedi in (0, 0), la figura guarda a destra (per guardare a sinistra si usa verso −1).
 */

export interface Posa {
  /** gambe e braccia, un'unica path a tratto tondo */
  arti: string;
  busto: string;
  testa: [number, number];
  /** pallone in mano, se c'è */
  palla?: [number, number];
}

export const POSE = {
  'corsa-a': {
    busto: 'M1-31L5-50', testa: [7, -58.5],
    arti: 'M1-31L11-18L7-2L12-2M1-31L-7-18L-17-13M4-47L-6-39L-10-31M4-47L12-38L19-42', palla: [23, -38],
  },
  'corsa-b': {
    busto: 'M1-31L5-50', testa: [7, -58.5],
    arti: 'M1-31L9-19L4-6M1-31L-3-16L-8-1L-3-1M4-47L-4-38L-4-30M4-47L12-38L19-42', palla: [23, -38],
  },
  // corsa senza palla (chi taglia verso il canestro)
  'scatto-a': {
    busto: 'M1-31L6-50', testa: [8, -58.5],
    arti: 'M1-31L11-18L7-2L12-2M1-31L-7-18L-17-13M4-47L-6-40L-9-32M5-47L13-41L16-33',
  },
  'scatto-b': {
    busto: 'M1-31L6-50', testa: [8, -58.5],
    arti: 'M1-31L9-19L4-6M1-31L-3-16L-8-1L-3-1M4-47L12-40L18-44M5-47L-4-41L-6-33',
  },
  carica: {
    busto: 'M0-23L9-41', testa: [13, -48],
    arti: 'M0-23L11-14L4 0L9 0M0-23L-5-11L-2 0L3 0M8-38L14-28L19-26M7-38L11-27L17-24', palla: [23, -25],
  },
  // piegato sulle gambe a mani vuote: atterraggio o stacco senza palla
  atterra: {
    busto: 'M0-23L9-41', testa: [13, -48],
    arti: 'M0-23L11-14L4 0L9 0M0-23L-5-11L-2 0L3 0M8-38L15-31L20-34M7-38L10-29L15-30',
  },
  volo: {
    busto: 'M0-30L3-52', testa: [-1, -60],
    arti: 'M0-30L9-22L3-10M0-30L-6-20L-15-17M3-49L-7-43L-11-34M4-50L12-62L16-75', palla: [19, -81],
  },
  'volo-vuoto': {
    busto: 'M0-30L3-52', testa: [-1, -60],
    arti: 'M0-30L9-22L3-10M0-30L-6-20L-15-17M3-49L-7-43L-11-34M4-50L12-62L16-75',
  },
  appeso: {
    busto: 'M0-32L4-54', testa: [-3, -61],
    arti: 'M0-32L-1-17L-6-3M0-32L6-18L3-4M3-51L-6-44L-9-35M4-52L9-64L14-74',
  },
  // tiro piazzato: palla sopra la fronte, gomiti sotto
  tiro: {
    busto: 'M1-31L3-52', testa: [0, -60],
    arti: 'M1-31L4-16L2-1L7-1M1-31L-3-16L-4-1L1-1M3-49L10-57L9-67M3-49L6-58L4-67', palla: [8, -73],
  },
  // accompagnamento del tiro: braccio disteso e polso piegato
  rilascio: {
    busto: 'M1-31L3-52', testa: [0, -60],
    arti: 'M1-31L3-16L3-1M1-31L-2-16L-3-1M4-50L11-63L17-75L21-73M3-49L9-60L11-70',
  },
  // passaggio lungo a due mani, appena lasciato
  passaggio: {
    busto: 'M0-31L5-51', testa: [6, -59],
    arti: 'M0-31L8-17L10-1L15-1M0-31L-6-17L-10-2L-5-1M5-49L15-56L24-60M4-49L14-53L23-55',
  },
  // in difesa, braccia larghe
  difesa: {
    busto: 'M0-27L4-46', testa: [5, -54],
    arti: 'M0-27L9-14L12 0M0-27L-7-14L-10 0M4-44L14-48L20-58M3-43L-6-46L-10-56',
  },
  // stoppata: due braccia tese in alto
  muro: {
    busto: 'M0-31L2-53', testa: [-1, -61],
    arti: 'M0-31L4-18L1-4M0-31L-4-18L-7-5M3-50L8-64L12-80M2-50L5-65L6-79',
  },
  // tap a rimbalzo: un braccio solo, il più in alto possibile
  tap: {
    busto: 'M0-31L3-53', testa: [-2, -61],
    arti: 'M0-31L6-20L2-6M0-31L-5-19L-10-10M4-51L10-65L16-80M3-50L-5-44L-8-35',
  },
} satisfies Record<string, Posa>;

export type NomePosa = keyof typeof POSE;
