/**
 * Collega il dataset del sito ai calcoli di src/lib/previsioni.ts (solo in build).
 * Per una partita già giocata la stima usa solo le partite precedenti: è quella che si sarebbe vista quel giorno.
 * I giocatori nascosti (correzioni.json) non compaiono: d.persone li ha già tolti.
 */
import type { Dataset, GiornataNerviano } from './dataset.ts';
import { giocata } from './classifica.ts';
import { rosa } from './viste.ts';
import {
  backtest, marcatoriPrevisti, prevedi, simula, stimaModello,
  type Backtest, type MarcatorePrevisto, type Opzioni, type PartitaGiocata, type Previsione, type Simulazione,
} from './previsioni.ts';

/** Partite utili al modello: giocate in campo (con punteggio, non a tavolino), facoltativamente solo prima di una data. */
export function partitePerModello(d: Dataset, primaDi?: string): PartitaGiocata[] {
  return d.partite
    .filter((p) => giocata(p) && !p.escludi_medie && (!primaDi || p.data < primaDi))
    .map((p) => ({ id: p.id, data: p.data, casa: p.casa, ospite: p.ospite, pt_casa: p.pt_casa!, pt_ospite: p.pt_ospite! }));
}

/** Quota media dei punti di squadra segnati da un giocatore a referto, su tutti i tabellini del girone. */
export function quotaTipica(d: Dataset): number {
  const tot = new Map<string, number>();
  for (const t of d.tabelliniTutti) tot.set(`${t.partita}|${t.squadra}`, (tot.get(`${t.partita}|${t.squadra}`) ?? 0) + t.punti);
  const q = d.tabelliniTutti.map((t) => tot.get(`${t.partita}|${t.squadra}`)!).map((s, i) => (s ? d.tabelliniTutti[i]!.punti / s : null)).filter((x): x is number => x != null);
  return q.length ? q.reduce((a, b) => a + b, 0) / q.length : 1 / 11;
}

export interface PrevisioneSito {
  previsione: Previsione;
  sim: Simulazione;
  /** true se Nerviano gioca in casa: «a» della simulazione è sempre la squadra di casa */
  noiCasa: boolean;
  marcatori: { noi: MarcatorePrevisto[]; loro: MarcatorePrevisto[] };
  /** data fino a cui arrivano i dati usati (esclusa) o null se tutti */
  primaDi: string | null;
}

function marcatoriSquadra(d: Dataset, squadra: string, primaDi: string | null, campioni: number[], quota: number): MarcatorePrevisto[] {
  if (!d.playbasket) return [];
  const conTabellino = new Set(
    d.tabelliniTutti.filter((t) => t.squadra === squadra && (!primaDi || (d.partitaPerId.get(t.partita)?.data ?? '') < primaDi)).map((t) => t.partita),
  );
  const giocatori = rosa(d, squadra).map((p) => ({
    id: String(p.id),
    nome: p.nomeCompleto,
    partite: p.presenzePartite
      // solo le partite giocate con questa squadra (chi ha cambiato squadra porta con sé solo quelle)
      .filter((x) => conTabellino.has(x.partita.id) && (x.casa ? x.partita.casa : x.partita.ospite) === squadra)
      .map((x) => ({ punti: x.punti, squadra: x.fatti })),
  }));
  return marcatoriPrevisti(giocatori, conTabellino.size, campioni, { quotaTipica: quota });
}

/** Stima completa per una partita di Nerviano; null se i dati non bastano. */
export function previsionePartita(d: Dataset, g: GiornataNerviano, opz: Opzioni = {}): PrevisioneSito | null {
  if (!g.partita || !g.avversaria) return null;
  const primaDi = g.esito ? g.partita.data : null;
  const squadre = d.squadre.map((s) => s.slug);
  const m = stimaModello(partitePerModello(d, primaDi ?? undefined), squadre, opz);
  if (!m) return null;
  const p = g.partita;
  const previsione = prevedi(m, p.casa, p.ospite);
  const sim = simula(previsione.casa.atteso, previsione.ospite.atteso, previsione.sigma, previsione.rho);
  // punteggi simulati degli ospiti, per chi segna di più (quelli di casa sono gli stessi della probabilità di vittoria)
  const simOspite = simula(previsione.ospite.atteso, previsione.casa.atteso, previsione.sigma, previsione.rho, { seme: 7 });
  const quota = quotaTipica(d);
  const camp = (slug: string) => (slug === p.casa ? sim.campioniA : simOspite.campioniA);
  const noi = d.rif;
  const loro = g.avversaria;
  return {
    previsione,
    sim,
    noiCasa: g.casa,
    marcatori: { noi: marcatoriSquadra(d, noi, primaDi, camp(noi), quota), loro: marcatoriSquadra(d, loro, primaDi, camp(loro), quota) },
    primaDi,
  };
}

/** Backtest sulle partite giocate del girone, con e senza forma recente. */
export function validazione(d: Dataset): { base: Backtest | null; conForma: Backtest | null } {
  const partite = partitePerModello(d);
  const squadre = d.squadre.map((s) => s.slug);
  return { base: backtest(partite, squadre), conForma: backtest(partite, squadre, { pesoForma: 0.5 }) };
}
