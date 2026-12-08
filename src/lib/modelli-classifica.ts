/**
 * Quale modello usare per la previsione di fine campionato: candidati a confronto con lo stesso protocollo.
 *
 * Ogni candidato, date le partite giocate prima di una certa data, restituisce per una partita lo scarto atteso
 * (casa − ospiti) e la sua incertezza; da lì la probabilità che vinca la squadra di casa. Il confronto è un backtest
 * «walk-forward»: ogni giornata si prevede usando solo le partite giocate prima della sua prima gara, come si sarebbe
 * potuto fare quel giorno. Metriche: Brier e log-loss sulla vittoria, errore medio sullo scarto, calibrazione e
 * copertura degli intervalli; le differenze col modello più semplice hanno un intervallo bootstrap al 95%.
 *
 * Parametri scelti a priori (non cercati sul backtest, che con poche decine di partite premierebbe il caso).
 */
import { generatore, normali, risolvi, type PartitaGiocata } from './previsioni.ts';

// ---------------------------------------------------------------- strumenti

const somma = (a: readonly number[]) => a.reduce((s, v) => s + v, 0);
const mediaDi = (a: readonly number[]) => (a.length ? somma(a) / a.length : 0);

/** Funzione di ripartizione della normale standard (Abramowitz-Stegun 7.1.26, errore < 1,5·10⁻⁷). */
export function fi(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Fattorizzazione di Cholesky (matrice simmetrica definita positiva). */
export function cholesky(A: readonly number[][]): number[][] {
  const n = A.length;
  const L = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i]![j]!;
      for (let k = 0; k < j; k++) s -= L[i]![k]! * L[j]![k]!;
      L[i]![j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j]![j]!;
    }
  }
  return L;
}

// ---------------------------------------------------------------- interfaccia comune

export interface Predittore {
  /** scarto atteso casa − ospiti */
  scarto(casa: string, ospite: string): number;
  /** probabilità che vinca la squadra di casa */
  prob(casa: string, ospite: string): number;
  /** deviazione standard dello scarto di una singola partita (rumore della partita) */
  sigma: number;
  /** forza stimata di ogni squadra in punti di scarto contro una squadra media, campo neutro (per le spiegazioni) */
  forza: Map<string, number>;
  /** vantaggio del campo in punti */
  campo: number;
  /**
   * Estrae una «versione plausibile» delle forze (incertezza dei parametri): da usare una volta per stagione simulata.
   * Senza questa funzione il modello tratta le forze come note.
   */
  campiona?(rnd: () => number): (casa: string, ospite: string) => number;
}

export interface Candidato {
  chiave: string;
  nome: string;
  /** in una riga, per la tabella */
  descrizione: string;
  /** quanto è facile da spiegare a un tifoso: 1 = facilissimo, 3 = difficile */
  spiegabilita: 1 | 2 | 3;
  /** il modello dà anche lo scarto (per l'errore sullo scarto e la differenza canestri) */
  conScarto: boolean;
  stima(partite: readonly PartitaGiocata[], squadre: readonly string[]): Predittore | null;
}

/** Sotto queste partite nessun modello si stima. */
export const MIN_ALLENAMENTO = 6;
/** Partite fittizie «a scarto zero» con cui si tira verso la media la forza di ogni squadra (rating netto). */
export const LAMBDA_NETTO = 8;
/** Peso con cui un risultato sposta il rating Elo: circa 1/(partite + 8) a metà andata, come il ridge. */
export const K_ELO = 0.08;
/** Penalità sulla forza nel modello solo vittorie/sconfitte (logit): forza tipica ±1. */
export const LAMBDA_LOGIT = 1;

const deviazioneScarti = (scarti: readonly number[], gdl: number) => {
  const resto = scarti.length - gdl;
  return resto > 1 ? Math.min(30, Math.max(8, Math.sqrt(somma(scarti.map((r) => r * r)) / resto))) : 16;
};

const daScarto = (scarto: (c: string, o: string) => number, sigma: number) => (c: string, o: string) => fi(scarto(c, o) / sigma);

// ---------------------------------------------------------------- candidati

/** (a) Solo il fattore campo: tutte le squadre uguali. */
const soloCampo: Candidato = {
  chiave: 'campo', nome: 'Tutte uguali', spiegabilita: 1, conScarto: true,
  descrizione: 'Nessuna squadra è più forte: conta solo il vantaggio medio di chi gioca in casa.',
  stima(partite, squadre) {
    if (partite.length < MIN_ALLENAMENTO) return null;
    const scarti = partite.map((p) => p.pt_casa - p.pt_ospite);
    const campo = mediaDi(scarti);
    const sigma = deviazioneScarti(scarti.map((s) => s - campo), 1);
    const scarto = () => campo;
    return { scarto, prob: daScarto(scarto, sigma), sigma, campo, forza: new Map(squadre.map((s) => [s, 0])) };
  },
};

/** (a') La classifica di oggi: differenza canestri media delle due squadre. */
const medie: Candidato = {
  chiave: 'medie', nome: 'Differenza canestri media', spiegabilita: 1, conScarto: true,
  descrizione: 'Scarto atteso = campo + (differenza canestri a partita di una − quella dell\'altra) / 2, senza correzioni.',
  stima(partite, squadre) {
    if (partite.length < MIN_ALLENAMENTO) return null;
    const campo = mediaDi(partite.map((p) => p.pt_casa - p.pt_ospite));
    const d = new Map(squadre.map((s) => [s, [] as number[]]));
    for (const p of partite) {
      d.get(p.casa)?.push(p.pt_casa - p.pt_ospite - campo / 2);
      d.get(p.ospite)?.push(p.pt_ospite - p.pt_casa + campo / 2);
    }
    const forza = new Map(squadre.map((s) => [s, mediaDi(d.get(s) ?? [])]));
    const scarto = (c: string, o: string) => campo + ((forza.get(c) ?? 0) - (forza.get(o) ?? 0)) / 2;
    const sigma = deviazioneScarti(partite.map((p) => p.pt_casa - p.pt_ospite - scarto(p.casa, p.ospite)), squadre.length);
    return { scarto, prob: daScarto(scarto, sigma), sigma, campo, forza: new Map([...forza].map(([s, v]) => [s, v / 2])) };
  },
};

/**
 * (b) Ridge attacco/difesa: il modello della pagina «Partita in corso» (src/lib/previsioni.ts),
 * qui stimato direttamente sullo scarto per confrontarlo alla pari: attacco e difesa separati.
 */
function ridgeAttaccoDifesa(lambda = 8, lambdaCampo = 10): Candidato {
  return {
    chiave: 'attacco-difesa', nome: 'Attacco e difesa (modello della partita)', spiegabilita: 2, conScarto: true,
    descrizione: 'Due numeri per squadra (punti che segna e che concede in più della media), tirati verso la media finché le partite sono poche.',
    stima(partite, squadre) {
      if (partite.length < MIN_ALLENAMENTO) return null;
      const n = squadre.length;
      const ix = new Map(squadre.map((s, i) => [s, i]));
      const dim = 2 * n + 1;
      const oss = partite.flatMap((p) => [
        { a: ix.get(p.casa)!, d: n + ix.get(p.ospite)!, c: 0.5, y: p.pt_casa },
        { a: ix.get(p.ospite)!, d: n + ix.get(p.casa)!, c: -0.5, y: p.pt_ospite },
      ]);
      const mu = mediaDi(oss.map((o) => o.y));
      const A = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? (i === dim - 1 ? lambdaCampo : lambda) : 0)));
      const b = Array<number>(dim).fill(0);
      for (const o of oss) {
        const idx = [o.a, o.d, dim - 1];
        const val = [1, 1, o.c];
        for (let i = 0; i < 3; i++) {
          b[idx[i]!]! += val[i]! * (o.y - mu);
          for (let j = 0; j < 3; j++) A[idx[i]!]![idx[j]!]! += val[i]! * val[j]!;
        }
      }
      const { x, inversa } = risolvi(A, b);
      const att = (s: string) => x[ix.get(s)!]!;
      const dif = (s: string) => x[n + ix.get(s)!]!;
      const campo = x[dim - 1]!;
      const scarto = (c: string, o: string) => campo + att(c) + dif(o) - att(o) - dif(c);
      const residui = oss.map((o) => o.y - mu - x[o.a]! - x[o.d]! - o.c * campo);
      const sigmaPunti = deviazioneScarti(residui, dim);
      const sigma = sigmaPunti * Math.SQRT2;
      const forza = new Map(squadre.map((s) => [s, att(s) - dif(s)]));
      const L = cholesky(inversa.map((r) => r.map((v) => v * sigmaPunti * sigmaPunti)));
      return {
        scarto, prob: daScarto(scarto, sigma), sigma, campo, forza,
        campiona(rnd) {
          const z = Array.from({ length: dim }, () => normali(rnd)[0]);
          const xs = x.map((v, i) => v + somma(L[i]!.slice(0, i + 1).map((l, k) => l * z[k]!)));
          return (c, o) => xs[dim - 1]! + xs[ix.get(c)!]! + xs[n + ix.get(o)!]! - xs[ix.get(o)!]! - xs[n + ix.get(c)!]!;
        },
      };
    },
  };
}

/**
 * (c) Rating netto (Bradley-Terry «gaussiano» sullo scarto): un solo numero di forza per squadra,
 * scarto = campo + forza(casa) − forza(ospiti), forze tirate verso zero da LAMBDA_NETTO partite fittizie.
 * L'incertezza delle forze è la covarianza a posteriori σ²(X'X + Λ)⁻¹.
 */
function ratingNetto(lambda = LAMBDA_NETTO, lambdaCampo = 4): Candidato {
  return {
    chiave: 'netto', nome: 'Rating netto', spiegabilita: 1, conScarto: true,
    descrizione: 'Un numero di forza per squadra stimato dagli scarti, corretto per gli avversari incontrati e tirato verso la media finché le partite sono poche.',
    stima(partite, squadre) {
      if (partite.length < MIN_ALLENAMENTO) return null;
      const n = squadre.length;
      const ix = new Map(squadre.map((s, i) => [s, i]));
      const dim = n + 1;
      const A = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? (i === n ? lambdaCampo : lambda) : 0)));
      const XtX = Array.from({ length: dim }, () => Array<number>(dim).fill(0));
      const b = Array<number>(dim).fill(0);
      for (const p of partite) {
        const idx = [ix.get(p.casa)!, ix.get(p.ospite)!, n];
        const val = [1, -1, 1];
        const y = p.pt_casa - p.pt_ospite;
        for (let i = 0; i < 3; i++) {
          b[idx[i]!]! += val[i]! * y;
          for (let j = 0; j < 3; j++) {
            A[idx[i]!]![idx[j]!]! += val[i]! * val[j]!;
            XtX[idx[i]!]![idx[j]!]! += val[i]! * val[j]!;
          }
        }
      }
      const { x, inversa } = risolvi(A, b);
      let gdl = 0;
      for (let i = 0; i < dim; i++) for (let k = 0; k < dim; k++) gdl += inversa[i]![k]! * XtX[k]![i]!;
      const r = (s: string) => x[ix.get(s)!]!;
      const campo = x[n]!;
      const scarto = (c: string, o: string) => campo + r(c) - r(o);
      const sigma = deviazioneScarti(partite.map((p) => p.pt_casa - p.pt_ospite - scarto(p.casa, p.ospite)), gdl);
      const L = cholesky(inversa.map((riga) => riga.map((v) => v * sigma * sigma)));
      return {
        scarto, prob: daScarto(scarto, sigma), sigma, campo,
        forza: new Map(squadre.map((s) => [s, r(s)])),
        campiona(rnd) {
          const z = Array.from({ length: dim }, () => normali(rnd)[0]);
          const xs = x.map((v, i) => v + somma(L[i]!.slice(0, i + 1).map((l, k) => l * z[k]!)));
          return (c, o) => xs[n]! + xs[ix.get(c)!]! - xs[ix.get(o)!]!;
        },
      };
    },
  };
}

/**
 * (d) Elo sullo scarto: le partite si leggono in ordine di data e ogni risultato sposta i rating delle due squadre
 * di K × (scarto vero − scarto atteso). Pesa di più le partite recenti (decadimento implicito).
 * L'incertezza è la deviazione degli errori fatti prima di ogni partita.
 */
const elo: Candidato = {
  chiave: 'elo', nome: 'Elo sullo scarto', spiegabilita: 2, conScarto: true,
  descrizione: 'Rating aggiornato partita dopo partita: sale se si vince di più del previsto, scende se di meno. Le partite recenti contano di più.',
  stima(partite, squadre) {
    if (partite.length < MIN_ALLENAMENTO) return null;
    const ordinate = [...partite].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
    const r = new Map(squadre.map((s) => [s, 0]));
    const campo = mediaDi(ordinate.map((p) => p.pt_casa - p.pt_ospite));
    const errori: number[] = [];
    for (const p of ordinate) {
      const atteso = campo + r.get(p.casa)! - r.get(p.ospite)!;
      const e = p.pt_casa - p.pt_ospite - atteso;
      errori.push(e);
      r.set(p.casa, r.get(p.casa)! + K_ELO * e);
      r.set(p.ospite, r.get(p.ospite)! - K_ELO * e);
    }
    const scarto = (c: string, o: string) => campo + (r.get(c) ?? 0) - (r.get(o) ?? 0);
    const sigma = deviazioneScarti(errori, 1);
    return { scarto, prob: daScarto(scarto, sigma), sigma, campo, forza: r };
  },
};

/** (e) Solo vittorie e sconfitte (Bradley-Terry logistico con penalità ridge), stimato con Newton-Raphson. */
const soloVittorie: Candidato = {
  chiave: 'vittorie', nome: 'Solo vittorie e sconfitte', spiegabilita: 2, conScarto: false,
  descrizione: 'Ignora i punteggi: stima la forza solo da chi ha vinto e chi ha perso, contro chi.',
  stima(partite, squadre) {
    if (partite.length < MIN_ALLENAMENTO) return null;
    const n = squadre.length;
    const ix = new Map(squadre.map((s, i) => [s, i]));
    const dim = n + 1;
    const x = Array<number>(dim).fill(0);
    for (let it = 0; it < 25; it++) {
      const H = Array.from({ length: dim }, (_, i) => Array.from({ length: dim }, (_, j) => (i === j ? (i === n ? 0.5 : LAMBDA_LOGIT) : 0)));
      const g = x.map((v, i) => (i === n ? 0.5 : LAMBDA_LOGIT) * v);
      for (const p of partite) {
        const idx = [ix.get(p.casa)!, ix.get(p.ospite)!, n];
        const val = [1, -1, 1];
        const eta = x[idx[0]!]! - x[idx[1]!]! + x[n]!;
        const q = 1 / (1 + Math.exp(-eta));
        const y = p.pt_casa > p.pt_ospite ? 1 : 0;
        for (let i = 0; i < 3; i++) {
          g[idx[i]!]! -= val[i]! * (y - q);
          for (let j = 0; j < 3; j++) H[idx[i]!]![idx[j]!]! += val[i]! * val[j]! * q * (1 - q);
        }
      }
      const { x: passo } = risolvi(H, g);
      let max = 0;
      for (let i = 0; i < dim; i++) {
        x[i]! -= passo[i]!;
        max = Math.max(max, Math.abs(passo[i]!));
      }
      if (max < 1e-9) break;
    }
    const prob = (c: string, o: string) => 1 / (1 + Math.exp(-(x[n]! + x[ix.get(c)!]! - x[ix.get(o)!]!)));
    // scarto «equivalente» solo per completezza: logit → punti con la pendenza della normale (σ tipica 14)
    const k = 14 / 1.7;
    return {
      scarto: (c, o) => Math.log(prob(c, o) / (1 - prob(c, o))) * k, prob, sigma: 14, campo: x[n]! * k,
      forza: new Map(squadre.map((s) => [s, x[ix.get(s)!]! * k])),
    };
  },
};

/** (f) Media di due modelli: probabilità e scarti mediati, sigma la più grande delle due. */
function media(a: Candidato, b: Candidato): Candidato {
  return {
    chiave: `media-${a.chiave}-${b.chiave}`, nome: `Media: ${a.nome.toLowerCase()} + ${b.nome.toLowerCase()}`, spiegabilita: 3, conScarto: a.conScarto && b.conScarto,
    descrizione: 'La media delle due stime: a volte riduce gli errori di ciascuna, ma è più difficile da spiegare.',
    stima(partite, squadre) {
      const pa = a.stima(partite, squadre);
      const pb = b.stima(partite, squadre);
      if (!pa || !pb) return null;
      const scarto = (c: string, o: string) => (pa.scarto(c, o) + pb.scarto(c, o)) / 2;
      return {
        scarto, prob: (c, o) => (pa.prob(c, o) + pb.prob(c, o)) / 2, sigma: Math.max(pa.sigma, pb.sigma), campo: (pa.campo + pb.campo) / 2,
        forza: new Map(squadre.map((s) => [s, ((pa.forza.get(s) ?? 0) + (pb.forza.get(s) ?? 0)) / 2])),
      };
    },
  };
}

export const NETTO = ratingNetto();
export const CANDIDATI: readonly Candidato[] = [soloCampo, medie, ridgeAttaccoDifesa(), NETTO, elo, soloVittorie, media(NETTO, elo)];

// ---------------------------------------------------------------- backtest walk-forward

export interface PrevisioneBacktest {
  id: string;
  giornata: number;
  prob: number;
  scarto: number;
  sigma: number;
  vero: number;
}

export interface Metriche {
  chiave: string;
  nome: string;
  descrizione: string;
  spiegabilita: number;
  partite: number;
  brier: number;
  logloss: number;
  /** errore medio assoluto sullo scarto, null se il modello non dà lo scarto */
  mae: number | null;
  /** quota di partite vinte dalla favorita */
  indovinate: number;
  /** probabilità media data alla favorita (da confrontare con «indovinate»: calibrazione) */
  fiducia: number;
  /** quota di scarti veri dentro l'intervallo all'80% del modello */
  copertura: number | null;
  /** differenza di Brier rispetto a «Tutte uguali», con intervallo bootstrap al 95% (negativa = meglio) */
  vsBase: Differenza;
  /** differenza di Brier rispetto al modello col Brier più basso (positiva = peggio) */
  vsMigliore: Differenza;
  /** |fiducia − indovinate|: quanto la probabilità data alla favorita si discosta da quante volte vince davvero */
  erroreCalibrazione: number;
}

export interface Differenza {
  diff: number;
  da: number;
  a: number;
  /** l'intervallo al 95% esclude lo zero */
  significativa: boolean;
}

const Z80 = 1.2816;
const BOOTSTRAP = 2000;

/** Prima giornata prevista nel backtest: prima ci sono troppe poche partite per stimare qualsiasi modello. */
export const PRIMA_GIORNATA_TEST = 3;

export function walkForward(
  c: Candidato, partite: readonly (PartitaGiocata & { giornata: number })[], squadre: readonly string[],
): PrevisioneBacktest[] {
  const out: PrevisioneBacktest[] = [];
  const giornate = [...new Set(partite.map((p) => p.giornata))].sort((a, b) => a - b).filter((g) => g >= PRIMA_GIORNATA_TEST);
  for (const g of giornate) {
    const daPrevedere = partite.filter((p) => p.giornata === g);
    const inizio = daPrevedere.map((p) => p.data).sort()[0]!;
    const m = c.stima(partite.filter((p) => p.data < inizio), squadre);
    if (!m) continue;
    for (const p of daPrevedere) {
      out.push({ id: p.id, giornata: g, prob: m.prob(p.casa, p.ospite), scarto: m.scarto(p.casa, p.ospite), sigma: m.sigma, vero: p.pt_casa - p.pt_ospite });
    }
  }
  return out;
}

const brier = (p: PrevisioneBacktest) => (p.prob - (p.vero > 0 ? 1 : 0)) ** 2;
const logloss = (p: PrevisioneBacktest) => {
  const q = Math.min(0.99, Math.max(0.01, p.prob));
  return -(p.vero > 0 ? Math.log(q) : Math.log(1 - q));
};

/** Confronta tutti i candidati sulle stesse partite, con il bootstrap appaiato rispetto al primo (il più semplice). */
export function confrontaModelli(
  partite: readonly (PartitaGiocata & { giornata: number })[], squadre: readonly string[], candidati: readonly Candidato[] = CANDIDATI,
): Metriche[] {
  const prev = candidati.map((c) => walkForward(c, partite, squadre));
  // solo le partite previste da tutti, perché il confronto sia alla pari
  const comuni = new Set(prev[0]!.map((p) => p.id).filter((id) => prev.every((l) => l.some((p) => p.id === id))));
  const allineate = prev.map((l) => l.filter((p) => comuni.has(p.id)));
  const n = comuni.size;
  const rnd = generatore(20_261_208);
  const campioni = Array.from({ length: BOOTSTRAP }, () => Array.from({ length: n }, () => Math.floor(rnd() * n)));
  const b = allineate.map((l) => l.map(brier));
  const iMigliore = b.map(mediaDi).indexOf(Math.min(...b.map(mediaDi)));
  const confronta = (x: number[], y: number[]): Differenza => {
    const diffs = campioni.map((idx) => mediaDi(idx.map((i) => x[i]! - y[i]!))).sort((p, q) => p - q);
    const da = diffs[Math.floor(0.025 * BOOTSTRAP)]!;
    const a = diffs[Math.floor(0.975 * BOOTSTRAP)]!;
    return { diff: mediaDi(x) - mediaDi(y), da, a, significativa: da > 0 || a < 0 };
  };
  return candidati.map((c, k) => {
    const l = allineate[k]!;
    const fav = l.map((p) => ({ p: Math.max(p.prob, 1 - p.prob), ok: (p.prob >= 0.5) === p.vero > 0 }));
    const indovinate = mediaDi(fav.map((f) => (f.ok ? 1 : 0)));
    const fiducia = mediaDi(fav.map((f) => f.p));
    return {
      chiave: c.chiave, nome: c.nome, descrizione: c.descrizione, spiegabilita: c.spiegabilita, partite: n,
      brier: mediaDi(b[k]!), logloss: mediaDi(l.map(logloss)),
      mae: c.conScarto ? mediaDi(l.map((p) => Math.abs(p.vero - p.scarto))) : null,
      indovinate, fiducia, erroreCalibrazione: Math.abs(fiducia - indovinate),
      copertura: c.conScarto ? mediaDi(l.map((p) => (Math.abs(p.vero - p.scarto) <= Z80 * p.sigma ? 1 : 0))) : null,
      vsBase: confronta(b[k]!, b[0]!),
      vsMigliore: confronta(b[k]!, b[iMigliore]!),
    };
  });
}

/**
 * Sceglie il modello (accuratezza prima, spiegabilità poi):
 * 1. restano in gara i modelli dai punteggi (servono gli scarti per la differenza canestri) che non sono peggiori
 *    del più accurato in modo statisticamente credibile (intervallo bootstrap della differenza di Brier che comprende lo zero);
 * 2. tra questi vince il più facile da spiegare, poi il meglio calibrato, poi il Brier più basso.
 */
export function scegliModello(m: readonly Metriche[]): Metriche {
  return [...m]
    .filter((x) => x.mae != null && !x.vsMigliore.significativa)
    .sort((a, b) => a.spiegabilita - b.spiegabilita || a.erroreCalibrazione - b.erroreCalibrazione || a.brier - b.brier)[0]
    ?? m[0]!;
}

/** Almeno un modello batte «Tutte uguali» in modo statisticamente credibile? */
export const qualcunoBatteBase = (m: readonly Metriche[]): boolean => m.some((x) => x.vsBase.significativa && x.vsBase.diff < 0);
