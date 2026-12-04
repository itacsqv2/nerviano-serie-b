/**
 * Collega il dataset del sito ai calcoli di src/lib/infografica.ts (solo in build).
 * I giocatori nascosti (correzioni.json) non ci sono: d.persone e d.tabellini li hanno già tolti.
 */
import type { Dataset, Persona } from './dataset.ts';
import { giocata } from './classifica.ts';
import { stagionePrecedente } from './nomi.ts';
import {
  codiceBarre, coloriInfografica, dettaglio, MINIMO_PROFILO, percorsoCarriera, profilo,
  type CodiceBarre, type ColoriInfografica, type DatiProfilo, type Dettaglio, type PartitaSquadra, type PercorsoCarriera, type Profilo,
} from './infografica.ts';

export interface InfograficaGiocatore {
  colori: ColoriInfografica | null;
  barre: CodiceBarre;
  /** partite a referto con un'altra squadra in questa stagione (cambio di squadra) */
  altrove: number;
  carriera: PercorsoCarriera;
  profilo: Profilo;
  dettaglio: Dettaglio | null;
}

const coperture = new WeakMap<Dataset, Set<string>>();
const gironi = new WeakMap<Dataset, DatiProfilo[]>();

/** Coppie «partita|squadra» che hanno il tabellino (con i giocatori nascosti, che contano per sapere se c'è). */
function copertura(d: Dataset): Set<string> {
  let c = coperture.get(d);
  if (!c) coperture.set(d, (c = new Set(d.tabelliniTutti.map((t) => `${t.partita}|${t.squadra}`))));
  return c;
}

/** Partite già giocate da una squadra, con l'indicazione del tabellino. */
export function partiteSquadra(d: Dataset, slug: string): PartitaSquadra[] {
  const cop = copertura(d);
  return d.partite
    .filter((p) => giocata(p) && (p.casa === slug || p.ospite === slug))
    .map((p) => ({ id: p.id, giornata: p.giornata, avversaria: p.casa === slug ? p.ospite : p.casa, casa: p.casa === slug, conTabellino: cop.has(`${p.id}|${slug}`) }));
}

/** Punti del giocatore partita per partita, solo con la squadra attuale. */
function puntiConSquadra(p: Persona): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of p.presenzePartite) {
    const squadra = x.casa ? x.partita.casa : x.partita.ospite;
    if (squadra === p.squadra) m.set(x.partita.id, x.punti);
  }
  return m;
}

function perProfilo(d: Dataset, p: Persona, cb: CodiceBarre): DatiProfilo {
  const prec = stagionePrecedente(d.stagione.stagione);
  const prima = p.carriera.righe.filter((r) => r.stagione === prec && r.senior && (r.presenze ?? 0) > 0 && r.punti != null);
  const presPrima = prima.reduce((t, r) => t + r.presenze!, 0);
  return {
    id: p.id,
    punti: cb.slot.filter((s) => s.stato === 'giocata').map((s) => s.punti!),
    quota: cb.quota,
    esperienza: p.carriera.righe.filter((r) => r.senior).reduce((t, r) => t + (r.presenze ?? 0), 0),
    mediaPrima: presPrima >= MINIMO_PROFILO ? prima.reduce((t, r) => t + r.punti!, 0) / presPrima : null,
    minorenne: p.minorenne,
  };
}

/** Tutti i giocatori del girone (non gli allenatori), base del profilo normalizzato. */
function girone(d: Dataset): DatiProfilo[] {
  let g = gironi.get(d);
  if (!g) {
    const partite = new Map<string, PartitaSquadra[]>();
    g = d.persone
      .filter((p) => !p.allenatore)
      .map((p) => {
        if (!partite.has(p.squadra)) partite.set(p.squadra, partiteSquadra(d, p.squadra));
        return perProfilo(d, p, codiceBarre(partite.get(p.squadra)!, puntiConSquadra(p)));
      });
    gironi.set(d, g);
  }
  return g;
}

export function infografica(d: Dataset, p: Persona): InfograficaGiocatore {
  const punti = puntiConSquadra(p);
  const barre = codiceBarre(partiteSquadra(d, p.squadra), punti);
  return {
    colori: coloriInfografica(d.sq(p.squadra).colori),
    barre,
    altrove: p.presenzePartite.length - punti.size,
    carriera: percorsoCarriera(p.carriera.righe),
    profilo: profilo(perProfilo(d, p, barre), girone(d)),
    dettaglio: dettaglio(barre, p.altezza, p.minorenne),
  };
}
