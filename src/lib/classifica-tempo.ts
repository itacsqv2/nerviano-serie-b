/**
 * La classifica nel tempo (pagina /classifica): come cambia giornata dopo giornata e dove potrebbe finire.
 * Tutto calcolato dai risultati del repository, niente salvato.
 *
 * - storicoClassifica: la classifica ricostruita con calcolaClassifica dopo ogni giornata. Conta la data in cui
 *   una partita si è giocata, non la giornata del calendario: un recupero entra quando si gioca davvero.
 * - previsioneFinale: simula le partite che mancano con il modello di src/lib/previsioni.ts (seme fisso,
 *   4.000 stagioni) e ordina ogni stagione simulata con le stesse regole della classifica (scontri diretti compresi).
 * - posizionaEtichette: etichette dei punti di un grafico a dispersione senza sovrapposizioni (prova 8 posizioni).
 */
import type { Guida } from '../schemas/index.ts';
import { calcolaClassifica, giocata, type PartitaClassifica, type RigaClassifica } from './classifica.ts';
import { generatore, normali, SEME, type PartitaGiocata } from './previsioni.ts';
import { NETTO, type Candidato } from './modelli-classifica.ts';

export interface PartitaTempo extends PartitaClassifica {
  data: string;
}

export type OpzioniClassifica = Parameters<typeof calcolaClassifica>[2];

export interface Tappa {
  giornata: number;
  /** data dell'ultima partita compresa (ISO) */
  fino: string;
  /** partite entrate in classifica in questa tappa (quelle della giornata e gli eventuali recuperi), in ordine di data */
  partite: PartitaTempo[];
  classifica: RigaClassifica[];
}

const contaPer = (opz: OpzioniClassifica) => (p: PartitaTempo) => giocata(p) && opz.stati.includes(p.stato);

/**
 * Una tappa per ogni giornata con almeno una partita giocata. La tappa della giornata g comprende tutte le partite
 * giocate fino all'ultima data della giornata g (anticipi e recuperi compresi): una gara rinviata resta fuori
 * finché non si gioca e poi entra nella tappa in cui cade la sua data.
 */
export function storicoClassifica(partite: readonly PartitaTempo[], squadre: readonly string[], opz: OpzioniClassifica): Tappa[] {
  const valide = partite.filter(contaPer(opz)).sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  const giornate = [...new Set(valide.map((p) => p.giornata))].sort((a, b) => a - b);
  const out: Tappa[] = [];
  let fino = '';
  for (const g of giornate) {
    const ultima = valide.filter((p) => p.giornata === g).map((p) => p.data).sort().at(-1)!;
    // una giornata giocata tutta prima di un recupero già contato non torna indietro nel tempo
    const nuovoFino = ultima > fino ? ultima : fino;
    const nuove = valide.filter((p) => p.data > fino && p.data <= nuovoFino);
    // giornata giocata tutta in anticipo (già contata): la tappa si salta, non aggiungerebbe nulla
    if (!nuove.length) continue;
    fino = nuovoFino;
    const comprese = valide.filter((p) => p.data <= fino);
    out.push({ giornata: g, fino, partite: nuove, classifica: calcolaClassifica(comprese, squadre, opz) });
  }
  return out;
}

// ---------------------------------------------------------------- previsione di fine campionato

export interface PrevisioneSquadra {
  squadra: string;
  /** probabilità di finire in ogni posizione: indice 0 = 1ª */
  distribuzione: number[];
  /** posizione media nelle simulazioni */
  media: number;
  /** posizione più frequente */
  moda: number;
  /** intervallo all'80%: 10° e 90° percentile della posizione finale */
  intervallo: [number, number];
  /** probabilità di finire in ogni zona (Playoff, Salvezza, …) */
  zone: { zona: string; prob: number }[];
  /** cosa muove la stima, calcolato dai dati (il testo lo scrive la pagina) */
  motivi: Motivi;
}

export interface Motivi {
  /** forza stimata in punti di scarto contro una squadra media, campo neutro */
  forza: number;
  /** posto della forza nel girone (1 = la più forte) */
  rangoForza: number;
  /** posizione oggi */
  posizione: number;
  /** partite che restano, di cui in casa */
  restanti: number;
  inCasa: number;
  /** forza media delle avversarie che restano meno forza media di tutte le altre squadre (positivo = calendario più duro) */
  calendario: number;
  /** squadre con posizione media vicina (entro 1) da affrontare ancora: scontri diretti che pesano */
  rivali: string[];
}

export interface PrevisioneFinale {
  simulazioni: number;
  /** partite ancora da giocare simulate */
  restanti: number;
  /** partite giocate in campo usate per stimare il modello */
  partiteModello: number;
  /** ordinate per posizione media (a parità, per posizione attuale) */
  squadre: PrevisioneSquadra[];
}

/** Probabilità cumulata → posizione (1-based) del quantile q. */
export function quantilePosizione(distribuzione: readonly number[], q: number): number {
  let c = 0;
  for (let i = 0; i < distribuzione.length; i++) {
    c += distribuzione[i]!;
    if (c >= q - 1e-9) return i + 1;
  }
  return distribuzione.length;
}

/**
 * Stagioni simulate per la previsione di fine campionato. Misurato sui dati del 2026-12-08 (134 partite da giocare):
 * con 4.000 stagioni i percentili 10°/90° e la posizione più probabile di ogni squadra sono identici con due semi
 * diversi e la posizione media cambia di meno di 0,05; l'errore di campionamento di una probabilità è ≤ 0,8 punti
 * percentuali. Più stagioni allungherebbero la build senza cambiare ciò che si mostra.
 */
export const STAGIONI = 4_000;

/** Ordina come calcolaClassifica, ma su accumulatori già pronti: punti, poi scontri diretti solo tra i pari punti. */
function ordina(
  squadre: readonly string[], punti: Float64Array, diff: Float64Array, pf: Float64Array,
  partite: readonly { c: number; o: number; d: number }[], nomi: readonly string[],
): number[] {
  const idx = squadre.map((_, i) => i).sort((a, b) => punti[b]! - punti[a]!);
  const out: number[] = [];
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j < idx.length && punti[idx[j]!] === punti[idx[i]!]) j++;
    const gruppo = idx.slice(i, j);
    if (gruppo.length > 1) {
      const dentro = new Set(gruppo);
      const sp = new Map(gruppo.map((s) => [s, 0]));
      const sd = new Map(gruppo.map((s) => [s, 0]));
      for (const m of partite) {
        if (!dentro.has(m.c) || !dentro.has(m.o)) continue;
        sd.set(m.c, sd.get(m.c)! + m.d);
        sd.set(m.o, sd.get(m.o)! - m.d);
        const v = m.d > 0 ? m.c : m.o;
        sp.set(v, sp.get(v)! + 2);
      }
      gruppo.sort((a, b) => sp.get(b)! - sp.get(a)! || sd.get(b)! - sd.get(a)! || diff[b]! - diff[a]! || pf[b]! - pf[a]!
        || nomi[a]!.localeCompare(nomi[b]!, 'it'));
    }
    out.push(...gruppo);
    i = j;
  }
  return out;
}

/**
 * Simula le partite non ancora giocate e ordina ogni stagione simulata con le regole della classifica
 * (punti, scontri diretti tra le squadre a pari punti, differenza canestri, punti segnati, nome).
 * Per ogni partita si estrae solo lo scarto, da una normale con media = scarto atteso del modello (di default il
 * rating netto di src/lib/modelli-classifica.ts, scelto col confronto) e deviazione standard = sigma del modello.
 * Con `incertezza` le forze delle squadre non sono date per certe: ogni stagione simulata ne estrae una versione
 * plausibile dalla loro incertezza statistica, altrimenti gli intervalli verrebbero troppo stretti. Il segno dice chi vince (a scarto zero vince una delle due a caso: il supplementare),
 * il valore serve agli scontri diretti e alla differenza canestri. I punti segnati simulati sono quelli attesi
 * (contano solo al quarto criterio di parità).
 * @returns null se le partite giocate sono troppo poche per stimare il modello
 */
export function previsioneFinale(
  partite: readonly PartitaTempo[], squadre: readonly string[], opz: OpzioniClassifica,
  { n = STAGIONI, seme = SEME + 2, modello = NETTO, incertezza = true }: { n?: number; seme?: number; modello?: Candidato; incertezza?: boolean } = {},
): PrevisioneFinale | null {
  const conta = contaPer(opz);
  const giocate = partite.filter(conta);
  const perModello: PartitaGiocata[] = giocate
    .filter((p) => !p.escludi_medie)
    .map((p) => ({ id: p.id, data: p.data, casa: p.casa, ospite: p.ospite, pt_casa: p.pt_casa!, pt_ospite: p.pt_ospite! }));
  const m = modello.stima(perModello, squadre);
  if (!m) return null;
  const ix = new Map(squadre.map((s, i) => [s, i]));
  const N = squadre.length;
  // accumulatori delle partite già giocate (con le penalizzazioni), da cui riparte ogni stagione simulata
  const base = calcolaClassifica(giocate, squadre, opz);
  const p0 = new Float64Array(N), d0 = new Float64Array(N), f0 = new Float64Array(N);
  for (const r of base) {
    const i = ix.get(r.squadra)!;
    p0[i] = r.punti; d0[i] = r.diff; f0[i] = r.pf;
  }
  const scontri: { c: number; o: number; d: number }[] = giocate.map((p) => ({ c: ix.get(p.casa)!, o: ix.get(p.ospite)!, d: p.pt_casa! - p.pt_ospite! }));
  const mediaPunti = perModello.length ? perModello.reduce((t, p) => t + p.pt_casa + p.pt_ospite, 0) / (2 * perModello.length) : 75;
  // le partite senza risultato contato (da giocare o rinviate) sono quelle da simulare
  const restanti = partite.filter((p) => !conta(p) && ix.has(p.casa) && ix.has(p.ospite)).map((p) => {
    const scarto = m.scarto(p.casa, p.ospite);
    return { casa: p.casa, ospite: p.ospite, c: ix.get(p.casa)!, o: ix.get(p.ospite)!, scarto, pc: mediaPunti + scarto / 2, po: mediaPunti - scarto / 2 };
  });
  const nomi = squadre.map((s) => opz.nomi?.get(s) ?? s);
  const rnd = generatore(seme);
  const conteggi = squadre.map(() => new Float64Array(N));
  const pt = new Float64Array(N), df = new Float64Array(N), pf = new Float64Array(N);
  const sim = restanti.map((r) => ({ c: r.c, o: r.o, d: 0 }));
  const tutte = [...scontri, ...sim];
  for (let k = 0; k < n; k++) {
    pt.set(p0); df.set(d0); pf.set(f0);
    // incertezza sulle forze: una «versione plausibile» dei rating per ogni stagione simulata
    const forze = incertezza && m.campiona ? m.campiona(rnd) : null;
    for (let j = 0; j < restanti.length; j++) {
      const r = restanti[j]!;
      let d = Math.round((forze ? forze(r.casa, r.ospite) : r.scarto) + m.sigma * normali(rnd)[0]);
      if (d === 0) d = rnd() < 0.5 ? 1 : -1;
      sim[j]!.d = d;
      pt[d > 0 ? r.c : r.o]! += 2;
      df[r.c]! += d; df[r.o]! -= d;
      pf[r.c]! += r.pc; pf[r.o]! += r.po;
    }
    ordina(squadre, pt, df, pf, tutte, nomi).forEach((s, pos) => conteggi[s]![pos]!++);
  }
  const attuale = new Map(base.map((r) => [r.squadra, r.posizione]));
  const zone: Guida['zone'] = opz.zone ?? [];
  const medie = squadre.map((_, i) => [...conteggi[i]!].reduce((t, c, q) => t + (c / n) * (q + 1), 0));
  const forza = (s: string) => m.forza.get(s) ?? 0;
  const perForza = [...squadre].sort((a, b) => forza(b) - forza(a));
  const righe = squadre.map((s, i): PrevisioneSquadra => {
    const distribuzione = [...conteggi[i]!].map((c) => c / n);
    const media = medie[i]!;
    const moda = distribuzione.indexOf(Math.max(...distribuzione)) + 1;
    const mie = restanti.filter((r) => r.c === i || r.o === i);
    const avversarie = mie.map((r) => squadre[r.c === i ? r.o : r.c]!);
    const altre = squadre.filter((x) => x !== s);
    const mediaAltre = altre.reduce((t, x) => t + forza(x), 0) / Math.max(1, altre.length);
    const rivali = [...new Set(avversarie)].filter((x) => Math.abs(medie[ix.get(x)!]! - media) <= 1)
      .sort((a, b) => Math.abs(medie[ix.get(a)!]! - media) - Math.abs(medie[ix.get(b)!]! - media));
    return {
      squadra: s, distribuzione, media, moda,
      intervallo: [quantilePosizione(distribuzione, 0.1), quantilePosizione(distribuzione, 0.9)],
      zone: zone.map((z) => ({ zona: z.zona, prob: distribuzione.slice(z.da - 1, z.a).reduce((t, p) => t + p, 0) })),
      motivi: {
        forza: forza(s), rangoForza: perForza.indexOf(s) + 1, posizione: attuale.get(s)!,
        restanti: mie.length, inCasa: mie.filter((r) => r.c === i).length,
        calendario: avversarie.length ? avversarie.reduce((t, x) => t + forza(x), 0) / avversarie.length - mediaAltre : 0,
        rivali,
      },
    };
  });
  righe.sort((x, y) => x.media - y.media || attuale.get(x.squadra)! - attuale.get(y.squadra)!);
  return { simulazioni: n, restanti: restanti.length, partiteModello: perModello.length, squadre: righe };
}

export interface VerificaPosizioni {
  /** giornata da cui si è fatta la previsione «a ritroso» */
  da: number;
  /** giornata (ultima giocata) di cui si confrontano le posizioni */
  a: number;
  squadre: number;
  /** errore medio assoluto della posizione media prevista */
  errore: number;
  /** errore medio se si dice «resta dov'è» (la posizione alla giornata di partenza) */
  erroreFermo: number;
  /** quota di squadre finite dentro l'intervallo all'80% */
  copertura: number;
}

/**
 * Verifica a ritroso della previsione di posizione: dalla giornata `da` si simulano le partite giocate dopo
 * (come se non si conoscessero) e si confronta con la classifica vera di oggi. Le partite non ancora giocate
 * restano fuori: l'obiettivo è la classifica dell'ultima giornata, non quella finale.
 */
export function verificaPosizioni(
  partite: readonly PartitaTempo[], squadre: readonly string[], opz: OpzioniClassifica,
  origini: readonly number[], opzioni: Parameters<typeof previsioneFinale>[3] = {},
): VerificaPosizioni[] {
  const tappe = storicoClassifica(partite, squadre, opz);
  const ultima = tappe.at(-1);
  if (!ultima) return [];
  const vera = new Map(ultima.classifica.map((r) => [r.squadra, r.posizione]));
  const giocate = partite.filter(contaPer(opz));
  const out: VerificaPosizioni[] = [];
  for (const g of origini) {
    const t = tappe.find((x) => x.giornata === g);
    if (!t || t === ultima) continue;
    const nascoste = giocate.map((p) => (p.data <= t.fino ? p : { ...p, pt_casa: null, pt_ospite: null, stato: 'da_giocare' as const }));
    const f = previsioneFinale(nascoste, squadre, opz, opzioni);
    if (!f) continue;
    const allora = new Map(t.classifica.map((r) => [r.squadra, r.posizione]));
    const e = f.squadre.map((x) => Math.abs(x.media - vera.get(x.squadra)!));
    const ef = squadre.map((s) => Math.abs(allora.get(s)! - vera.get(s)!));
    const dentro = f.squadre.filter((x) => x.intervallo[0] <= vera.get(x.squadra)! && vera.get(x.squadra)! <= x.intervallo[1]).length;
    out.push({
      da: g, a: ultima.giornata, squadre: squadre.length,
      errore: e.reduce((a, b) => a + b, 0) / e.length,
      erroreFermo: ef.reduce((a, b) => a + b, 0) / ef.length,
      copertura: dentro / f.squadre.length,
    });
  }
  return out;
}

/** Per i test: l'ordinamento veloce usato nelle simulazioni, sugli stessi dati di calcolaClassifica. */
export function ordinaVeloce(partite: readonly PartitaTempo[], squadre: readonly string[], opz: OpzioniClassifica): string[] {
  const valide = partite.filter(contaPer(opz));
  const ix = new Map(squadre.map((s, i) => [s, i]));
  const N = squadre.length;
  const pt = new Float64Array(N), df = new Float64Array(N), pf = new Float64Array(N);
  for (const r of calcolaClassifica(valide, squadre, opz)) {
    const i = ix.get(r.squadra)!;
    pt[i] = r.punti; df[i] = r.diff; pf[i] = r.pf;
  }
  const sc = valide.map((p) => ({ c: ix.get(p.casa)!, o: ix.get(p.ospite)!, d: p.pt_casa! - p.pt_ospite! }));
  return ordina(squadre, pt, df, pf, sc, squadre.map((s) => opz.nomi?.get(s) ?? s)).map((i) => squadre[i]!);
}

// ---------------------------------------------------------------- etichette senza sovrapposizioni

export interface PuntoEtichetta {
  id: string;
  x: number;
  y: number;
  testo: string;
  /** l'etichetta c'è sempre, al limite sovrapposta (Nerviano) */
  obbligatoria?: boolean;
}

export interface Etichetta {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

interface Box { x0: number; y0: number; x1: number; y1: number }

/**
 * Per ogni punto, nell'ordine dato (i primi hanno la precedenza), la prima di 8 posizioni attorno al punto che non
 * copre altri punti, altre etichette o i bordi dell'area. Se nessuna è libera l'etichetta si omette (il nome resta
 * nel tooltip e nella tabella), tranne per i punti obbligatori.
 */
export function posizionaEtichette(
  punti: readonly PuntoEtichetta[],
  area: { x0: number; y0: number; x1: number; y1: number },
  { larghezzaCarattere = 6.6, altezza = 13, raggio = 7 } = {},
): Map<string, Etichetta> {
  const occupati: Box[] = punti.map((p) => ({ x0: p.x - raggio, y0: p.y - raggio, x1: p.x + raggio, y1: p.y + raggio }));
  const scontra = (b: Box) =>
    occupati.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)
    || b.x0 < area.x0 || b.x1 > area.x1 || b.y0 < area.y0 - 4 || b.y1 > area.y1;
  const prove: [number, number, Etichetta['anchor']][] = [
    [10, 4, 'start'], [-10, 4, 'end'], [0, -11, 'middle'], [0, 19, 'middle'],
    [8, -8, 'start'], [-8, -8, 'end'], [8, 15, 'start'], [-8, 15, 'end'],
  ];
  const out = new Map<string, Etichetta>();
  for (const p of punti) {
    const w = p.testo.length * larghezzaCarattere;
    const box = ([dx, dy, anchor]: (typeof prove)[number]): Box => {
      const x0 = anchor === 'start' ? p.x + dx : anchor === 'end' ? p.x + dx - w : p.x - w / 2;
      return { x0, y0: p.y + dy - altezza + 2, x1: x0 + w, y1: p.y + dy + 2 };
    };
    const scelta = prove.find((q) => !scontra(box(q))) ?? (p.obbligatoria ? prove[0] : undefined);
    if (scelta) {
      out.set(p.id, { x: p.x + scelta[0], y: p.y + scelta[1], anchor: scelta[2] });
      occupati.push(box(scelta));
    }
  }
  return out;
}
