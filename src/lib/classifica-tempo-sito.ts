/**
 * Collega il dataset del sito a src/lib/classifica-tempo.ts e src/lib/modelli-classifica.ts (solo in build).
 * Stesse gare della pagina classifica: se ci sono risultati non ancora omologati, la classifica nel tempo li comprende
 * (come la classifica provvisoria e il grafico attacco/difesa).
 */
import type { Dataset } from './dataset.ts';
import { giocata } from './classifica.ts';
import { f1 } from './formato.ts';
import {
  previsioneFinale, storicoClassifica, verificaPosizioni,
  type Motivi, type OpzioniClassifica, type PrevisioneFinale, type Tappa, type VerificaPosizioni,
} from './classifica-tempo.ts';
import { CANDIDATI, confrontaModelli, qualcunoBatteBase, scegliModello, type Metriche } from './modelli-classifica.ts';

export interface ClassificaNelTempo {
  opz: OpzioniClassifica;
  tappe: Tappa[];
  modelli: Metriche[];
  scelto: Metriche;
  /** almeno un modello batte «Tutte uguali» in modo credibile */
  battuto: boolean;
  previsione: PrevisioneFinale | null;
  verifica: VerificaPosizioni[];
  /** varianza dei punti segnati in una partita / media: 1 per una Poisson */
  dispersione: number;
}

const cache = new WeakMap<Dataset, ClassificaNelTempo>();

/** Giornate da cui rifare la previsione a ritroso: ogni 2 giornate, dalla 4ª alla penultima giocata. */
export function originiVerifica(giornate: readonly number[]): number[] {
  const ultima = Math.max(0, ...giornate);
  return giornate.filter((g) => g >= 4 && g < ultima && (ultima - g) % 2 === 1);
}

export function classificaNelTempo(d: Dataset): ClassificaNelTempo {
  const c = cache.get(d);
  if (c) return c;
  const opz: OpzioniClassifica = {
    stati: d.ufficiosi.length ? ['omologata', 'ufficioso'] : ['omologata'],
    penalizzazioni: d.correzioni.penalizzazioni, zone: d.guida.zone, nomi: d.nomi,
  };
  const squadre = d.squadre.map((s) => s.slug);
  const tappe = storicoClassifica(d.partite, squadre, opz);
  const inCampo = d.partite
    .filter((p) => giocata(p) && opz.stati.includes(p.stato) && !p.escludi_medie)
    .map((p) => ({ id: p.id, data: p.data, giornata: p.giornata, casa: p.casa, ospite: p.ospite, pt_casa: p.pt_casa!, pt_ospite: p.pt_ospite! }));
  const modelli = inCampo.length ? confrontaModelli(inCampo, squadre) : [];
  const scelto = modelli.length ? scegliModello(modelli) : null;
  const modello = CANDIDATI.find((x) => x.chiave === scelto?.chiave);
  const previsione = modello ? previsioneFinale(d.partite, squadre, opz, { modello }) : null;
  const verifica = modello ? verificaPosizioni(d.partite, squadre, opz, originiVerifica(tappe.map((t) => t.giornata)), { modello, n: 2000 }) : [];
  const punti = inCampo.flatMap((p) => [p.pt_casa, p.pt_ospite]);
  const media = punti.reduce((a, b) => a + b, 0) / Math.max(1, punti.length);
  const varianza = punti.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, punti.length - 1);
  const out: ClassificaNelTempo = {
    opz, tappe, modelli, scelto: scelto!, battuto: qualcunoBatteBase(modelli), previsione, verifica,
    dispersione: media ? varianza / media : 0,
  };
  cache.set(d, out);
  return out;
}

/** Percentuale «onesta»: mai 0% o 100% se il risultato non è certo; sotto l'1% e sopra il 99% si dice così. */
export function percentuale(p: number, certo = false): string {
  if (!certo) {
    if (p < 0.005) return '<1%';
    if (p > 0.995) return '>99%';
  }
  return `${Math.round(p * 100)}%`;
}

/** Differenza di forza media delle avversarie oltre la quale il calendario si dice «più duro» o «più facile» (punti). */
export const SOGLIA_CALENDARIO = 0.75;

/**
 * Cosa muove la stima di una squadra, in italiano, calcolato dai dati: forza stimata rispetto alla classifica,
 * calendario che resta, scontri diretti con chi è vicino. Al massimo tre frasi brevi.
 */
export function motivazioni(m: Motivi, nome: (slug: string) => string, squadre: number): string[] {
  const out: string[] = [];
  if (m.restanti === 0) return ['Nessuna partita da giocare: la posizione è quella di oggi.'];
  const segno = m.forza >= 0 ? '+' : '−';
  const forza = `forza stimata ${m.rangoForza}ª su ${squadre} (${segno}${f1(Math.abs(m.forza))} punti contro una squadra media)`;
  if (m.rangoForza <= m.posizione - 3) out.push(`${maiuscola(forza)}, meglio della classifica: la stima la vede risalire.`);
  else if (m.rangoForza >= m.posizione + 3) out.push(`${maiuscola(forza)}, peggio della classifica: la stima la vede scendere.`);
  else out.push(`${maiuscola(forza)}, in linea con la classifica.`);
  const casa = `${m.restanti} ${m.restanti === 1 ? 'partita' : 'partite'} da giocare, ${m.inCasa} in casa`;
  if (m.calendario >= SOGLIA_CALENDARIO) out.push(`Calendario che resta più duro della media (avversarie +${f1(m.calendario)} punti): ${casa}.`);
  else if (m.calendario <= -SOGLIA_CALENDARIO) out.push(`Calendario che resta più facile della media (avversarie −${f1(-m.calendario)} punti): ${casa}.`);
  else out.push(`Calendario nella media: ${casa}.`);
  if (m.rivali.length) {
    const r = m.rivali.slice(0, 2).map(nome);
    out.push(`Vicine nella stima e ancora da affrontare: ${r.join(' e ')} (contano gli scontri diretti).`);
  }
  return out;
}

const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Gli stessi motivi in forma breve, per la tabella: «forza 3ª (+4,5), come in classifica · calendario medio, 8 in casa su 18 · vicine: X, Y». */
export function motiviBrevi(m: Motivi, nome: (slug: string) => string): string[] {
  if (m.restanti === 0) return ['nessuna partita da giocare'];
  const segno = m.forza >= 0 ? '+' : '−';
  const verso = m.rangoForza <= m.posizione - 3 ? 'meglio della classifica' : m.rangoForza >= m.posizione + 3 ? 'peggio della classifica' : 'come in classifica';
  const cal = m.calendario >= SOGLIA_CALENDARIO ? 'calendario più duro' : m.calendario <= -SOGLIA_CALENDARIO ? 'calendario più facile' : 'calendario medio';
  const out = [`forza ${m.rangoForza}ª (${segno}${f1(Math.abs(m.forza))}), ${verso}`, `${cal}, ${m.inCasa} in casa su ${m.restanti}`];
  if (m.rivali.length) out.push(`vicine: ${m.rivali.slice(0, 2).map(nome).join(', ')}`);
  return out;
}
