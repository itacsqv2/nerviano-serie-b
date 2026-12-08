import { describe, expect, it } from 'vitest';
import { calcolaClassifica } from '../src/lib/classifica.ts';
import {
  ordinaVeloce, posizionaEtichette, previsioneFinale, quantilePosizione, storicoClassifica, verificaPosizioni,
  type OpzioniClassifica, type PartitaTempo,
} from '../src/lib/classifica-tempo.ts';
import {
  CANDIDATI, NETTO, cholesky, confrontaModelli, fi, qualcunoBatteBase, scegliModello, walkForward, type Metriche,
} from '../src/lib/modelli-classifica.ts';
import { generatore } from '../src/lib/previsioni.ts';

const OPZ: OpzioniClassifica = { stati: ['omologata'] };
let progressivo = 0;
const partita = (giornata: number, data: string, casa: string, ospite: string, pc: number | null, po: number | null, stato: PartitaTempo['stato'] = 'omologata'): PartitaTempo =>
  ({ id: String(100000 + progressivo++), giornata, data, casa, ospite, pt_casa: pc, pt_ospite: po, stato });

/** Girone all'italiana andata e ritorno (metodo del cerchio), una giornata a settimana; forza[i] = punti di vantaggio. */
function girone(squadre: string[], forza: number[], seme = 1, giocateFinoA = Infinity): PartitaTempo[] {
  const rnd = generatore(seme);
  const s = [...squadre];
  if (s.length % 2) s.push('');
  const giri: [string, string][][] = [];
  for (let r = 0; r < s.length - 1; r++) {
    giri.push(Array.from({ length: s.length / 2 }, (_, i) => [s[i]!, s[s.length - 1 - i]!] as [string, string]).filter(([a, b]) => a && b));
    s.splice(1, 0, s.pop()!);
  }
  const tutte = [...giri, ...giri.map((g) => g.map(([a, b]) => [b, a] as [string, string]))];
  return tutte.flatMap((g, k) => g.map(([c, o]) => {
    const giornata = k + 1;
    const data = new Date(Date.UTC(2026, 9, 4 + 7 * k)).toISOString().slice(0, 10);
    if (giornata > giocateFinoA) return partita(giornata, data, c, o, null, null, 'da_giocare');
    const fc = forza[squadre.indexOf(c)]!, fo = forza[squadre.indexOf(o)]!;
    const rumore = () => Math.round((rnd() - 0.5) * 24);
    let pc = 76 + fc - fo + 2 + rumore(), po = 76 + fo - fc - 2 + rumore();
    if (pc === po) pc++;
    return partita(giornata, data, c, o, pc, po);
  }));
}

const SQ6 = ['a', 'b', 'c', 'd', 'e', 'f'];

describe('storico della classifica', () => {
  it('una tappa per giornata, con le partite in ordine', () => {
    const p = girone(SQ6, [6, 3, 0, 0, -3, -6], 1, 4);
    const t = storicoClassifica(p, SQ6, OPZ);
    expect(t.map((x) => x.giornata)).toEqual([1, 2, 3, 4]);
    expect(t.every((x) => x.partite.length === 3)).toBe(true);
    expect(t.at(-1)!.classifica).toEqual(calcolaClassifica(p, SQ6, OPZ));
  });

  it('una gara rinviata entra nella tappa in cui si gioca davvero (il recupero)', () => {
    const p = [
      partita(1, '2026-10-04', 'a', 'b', 80, 70),
      partita(2, '2026-10-11', 'a', 'c', 70, 60),
      // giornata 2 rinviata, recuperata dopo la giornata 3
      partita(2, '2026-10-21', 'b', 'd', 90, 60),
      partita(3, '2026-10-18', 'c', 'd', 75, 70),
    ];
    const t = storicoClassifica(p, ['a', 'b', 'c', 'd'], OPZ);
    expect(t.map((x) => x.giornata)).toEqual([1, 2]);
    // la tappa della giornata 2 arriva fino al recupero (ultima data della giornata) e comprende anche la 3ª
    expect(t[1]!.fino).toBe('2026-10-21');
    expect(t[1]!.partite.map((x) => x.data)).toEqual(['2026-10-11', '2026-10-18', '2026-10-21']);
  });

  it('il recupero non giocato resta fuori; la tappa successiva arriva quando si gioca', () => {
    const p = [
      partita(1, '2026-10-04', 'a', 'b', 80, 70),
      partita(1, '2026-10-04', 'c', 'd', 60, 70),
      partita(2, '2026-10-11', 'a', 'c', 70, 60),
      partita(2, '2026-10-11', 'b', 'd', null, null, 'da_giocare'),
    ];
    const t = storicoClassifica(p, ['a', 'b', 'c', 'd'], OPZ);
    expect(t.map((x) => x.partite.length)).toEqual([2, 1]);
    expect(t[1]!.classifica.find((r) => r.squadra === 'b')!.g).toBe(1);
  });

  it('le gare non omologate contano solo se lo stato è tra quelli richiesti', () => {
    const p = [partita(1, '2026-10-04', 'a', 'b', 80, 70), partita(2, '2026-10-11', 'b', 'a', 90, 70, 'ufficioso')];
    expect(storicoClassifica(p, ['a', 'b'], OPZ)).toHaveLength(1);
    expect(storicoClassifica(p, ['a', 'b'], { stati: ['omologata', 'ufficioso'] })).toHaveLength(2);
  });

  it('senza partite giocate non ci sono tappe', () => {
    expect(storicoClassifica([partita(1, '2026-10-04', 'a', 'b', null, null, 'da_giocare')], ['a', 'b'], OPZ)).toEqual([]);
  });
});

describe('ordinamento veloce = calcolaClassifica', () => {
  it('pari punti a 2: decide lo scontro diretto, non la differenza canestri', () => {
    const sq = ['a', 'b', 'c', 'd'];
    const p = [
      partita(1, '2026-10-04', 'a', 'b', 70, 71),
      partita(2, '2026-10-11', 'a', 'c', 120, 60),
      partita(2, '2026-10-11', 'b', 'd', 60, 70),
      partita(3, '2026-10-18', 'd', 'c', 70, 60),
    ];
    const att = calcolaClassifica(p, sq, OPZ).map((r) => r.squadra);
    expect(ordinaVeloce(p, sq, OPZ)).toEqual(att);
    // a e b a 2 punti: b ha vinto lo scontro diretto nonostante la differenza canestri molto peggiore
    expect(att).toEqual(['d', 'b', 'a', 'c']);
  });

  it('pari punti a 3 in cerchio: decide la differenza negli scontri diretti', () => {
    const p = [
      partita(1, '2026-10-04', 'a', 'b', 80, 70),
      partita(2, '2026-10-11', 'b', 'c', 80, 75),
      partita(3, '2026-10-18', 'c', 'a', 80, 78),
    ];
    expect(ordinaVeloce(p, ['a', 'b', 'c'], OPZ)).toEqual(calcolaClassifica(p, ['a', 'b', 'c'], OPZ).map((r) => r.squadra));
    // differenza negli scontri diretti: a +8, c −3, b −5
    expect(ordinaVeloce(p, ['a', 'b', 'c'], OPZ)).toEqual(['a', 'c', 'b']);
  });

  it('pari punti a 4 e penalizzazioni: stesso ordine su 300 stagioni casuali', () => {
    const sq = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const opz: OpzioniClassifica = { stati: ['omologata'], penalizzazioni: [{ squadra: 'c', punti: 2 }], nomi: new Map(sq.map((s) => [s, s.toUpperCase()])) };
    let pari4 = 0;
    for (let k = 0; k < 300; k++) {
      const p = girone(sq, sq.map(() => 0), k + 1, 3 + (k % 6));
      const cl = calcolaClassifica(p, sq, opz);
      const conta = new Map<number, number>();
      for (const r of cl) conta.set(r.punti, (conta.get(r.punti) ?? 0) + 1);
      if ([...conta.values()].some((v) => v >= 4)) pari4++;
      expect(ordinaVeloce(p, sq, opz)).toEqual(cl.map((r) => r.squadra));
    }
    expect(pari4).toBeGreaterThan(10);
  });
});

describe('previsione di fine campionato', () => {
  const sq = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const p = girone(sq, [9, 6, 3, 0, 0, -3, -6, -9], 3, 7);

  it('deterministica col seme, e distribuzioni che sommano a 1', () => {
    const a = previsioneFinale(p, sq, OPZ, { n: 500 })!;
    const b = previsioneFinale(p, sq, OPZ, { n: 500 })!;
    expect(a).toEqual(b);
    expect(a.restanti).toBe(28);
    for (const s of a.squadre) expect(s.distribuzione.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
    for (let pos = 0; pos < sq.length; pos++) expect(a.squadre.reduce((t, s) => t + s.distribuzione[pos]!, 0)).toBeCloseTo(1, 9);
    expect(a.squadre.map((s) => s.media)).toEqual([...a.squadre.map((s) => s.media)].sort((x, y) => x - y));
    for (const s of a.squadre) expect(s.intervallo[0]).toBeLessThanOrEqual(s.intervallo[1]);
  });

  it('un altro seme cambia poco', () => {
    const a = previsioneFinale(p, sq, OPZ, { n: 2000 })!;
    const b = previsioneFinale(p, sq, OPZ, { n: 2000, seme: 7 })!;
    for (const s of a.squadre) expect(Math.abs(s.media - b.squadre.find((x) => x.squadra === s.squadra)!.media)).toBeLessThan(0.25);
  });

  it('la squadra più forte finisce in media più in alto della più debole', () => {
    const f = previsioneFinale(p, sq, OPZ, { n: 1000 })!;
    const pos = (s: string) => f.squadre.find((x) => x.squadra === s)!.media;
    expect(pos('a')).toBeLessThan(pos('h'));
    expect(f.squadre.find((x) => x.squadra === 'a')!.motivi.rangoForza).toBeLessThan(f.squadre.find((x) => x.squadra === 'h')!.motivi.rangoForza);
  });

  it('nessuna gara residua: previsione degenere = classifica di oggi, con le penalizzazioni', () => {
    const tutte = girone(sq, [0, 0, 0, 0, 0, 0, 0, 0], 5);
    const opz: OpzioniClassifica = { stati: ['omologata'], penalizzazioni: [{ squadra: 'a', punti: 4 }] };
    const f = previsioneFinale(tutte, sq, opz, { n: 200 })!;
    const oggi = calcolaClassifica(tutte, sq, opz);
    expect(f.restanti).toBe(0);
    expect(f.squadre.map((s) => s.squadra)).toEqual(oggi.map((r) => r.squadra));
    for (const s of f.squadre) {
      const pos = oggi.find((r) => r.squadra === s.squadra)!.posizione;
      expect(s.distribuzione[pos - 1]).toBe(1);
      expect(s.intervallo).toEqual([pos, pos]);
      expect(s.motivi.restanti).toBe(0);
    }
  });

  it('le gare rinviate si simulano come quelle da giocare', () => {
    const conRinvio = p.map((x, i) => (i === 0 ? { ...x, pt_casa: null, pt_ospite: null, stato: 'da_giocare' } : x));
    expect(previsioneFinale(conRinvio, sq, OPZ, { n: 100 })!.restanti).toBe(29);
  });

  it('con troppe poche partite non si stima', () => {
    expect(previsioneFinale(p.slice(0, 5).concat(p.filter((x) => x.pt_casa == null)), sq, OPZ, { n: 100 })).toBeNull();
  });

  it("l'incertezza sulle forze allarga gli intervalli", () => {
    const largh = (inc: boolean) => previsioneFinale(p, sq, OPZ, { n: 2000, incertezza: inc })!.squadre.reduce((t, s) => t + s.intervallo[1] - s.intervallo[0], 0);
    expect(largh(true)).toBeGreaterThanOrEqual(largh(false));
  });

  it('quantili della posizione', () => {
    expect(quantilePosizione([0.05, 0.05, 0.5, 0.4], 0.1)).toBe(2);
    expect(quantilePosizione([0.05, 0.05, 0.5, 0.4], 0.9)).toBe(4);
    expect(quantilePosizione([1, 0, 0], 0.9)).toBe(1);
  });

  it('verifica a ritroso: errore e copertura per ogni giornata di partenza', () => {
    const v = verificaPosizioni(p, sq, OPZ, [3, 5, 7], { n: 300 });
    // dalla 7ª (l'ultima giocata) non c'è niente da prevedere
    expect(v.map((x) => x.da)).toEqual([3, 5]);
    for (const x of v) {
      expect(x.a).toBe(7);
      expect(x.copertura).toBeGreaterThanOrEqual(0);
      expect(x.copertura).toBeLessThanOrEqual(1);
    }
  });
});

describe('modelli a confronto', () => {
  it('normale cumulata e Cholesky', () => {
    expect(fi(0)).toBeCloseTo(0.5, 7);
    expect(fi(1.96)).toBeCloseTo(0.975, 3);
    expect(fi(-1.96)).toBeCloseTo(0.025, 3);
    const A = [[4, 2, 0.4], [2, 5, 1], [0.4, 1, 3]];
    const L = cholesky(A);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(L[i]!.reduce((t, v, k) => t + v * L[j]![k]!, 0)).toBeCloseTo(A[i]![j]!, 9);
  });

  const sq = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const giocate = girone(sq, [12, 8, 4, 0, 0, -4, -8, -12], 9)
    .map((x) => ({ id: x.id, data: x.data, giornata: x.giornata, casa: x.casa, ospite: x.ospite, pt_casa: x.pt_casa!, pt_ospite: x.pt_ospite! }));

  it('il rating netto ritrova l\'ordine delle forze e la probabilità è coerente con lo scarto', () => {
    const m = NETTO.stima(giocate, sq)!;
    expect(m.forza.get('a')!).toBeGreaterThan(m.forza.get('d')!);
    expect(m.forza.get('d')!).toBeGreaterThan(m.forza.get('h')!);
    expect(m.prob('a', 'h')).toBeGreaterThan(0.8);
    expect(m.prob('a', 'h') + m.prob('h', 'a')).toBeGreaterThan(0.9);
  });

  it('walk-forward: la previsione di una giornata non usa le partite dopo', () => {
    const prima = walkForward(NETTO, giocate, sq);
    const cambiate = giocate.map((x) => (x.giornata === 10 ? { ...x, pt_casa: 150, pt_ospite: 40 } : x));
    const dopo = walkForward(NETTO, cambiate, sq);
    const fino = (l: typeof prima) => l.filter((x) => x.giornata <= 10).map((x) => x.prob);
    expect(fino(dopo)).toEqual(fino(prima));
    expect(dopo.filter((x) => x.giornata === 11).map((x) => x.prob)).not.toEqual(prima.filter((x) => x.giornata === 11).map((x) => x.prob));
  });

  it('confronto: stesse partite per tutti, intervalli bootstrap ordinati, deterministico', () => {
    const m = confrontaModelli(giocate, sq);
    expect(m.map((x) => x.chiave)).toEqual(CANDIDATI.map((c) => c.chiave));
    expect(new Set(m.map((x) => x.partite)).size).toBe(1);
    for (const x of m) {
      expect(x.vsBase.da).toBeLessThanOrEqual(x.vsBase.a);
      expect(x.brier).toBeGreaterThan(0);
      expect(x.brier).toBeLessThan(0.5);
    }
    expect(m[0]!.vsBase.diff).toBe(0);
    expect(confrontaModelli(giocate, sq)).toEqual(m);
    // con forze così diverse il rating netto batte «tutte uguali»
    expect(m.find((x) => x.chiave === 'netto')!.brier).toBeLessThan(m[0]!.brier);
  });

  const met = (chiave: string, brier: number, spiegabilita: number, cal: number, signif = false, mae: number | null = 10): Metriche => ({
    chiave, nome: chiave, descrizione: '', spiegabilita, partite: 60, brier, logloss: 0.6, mae, indovinate: 0.6, fiducia: 0.6,
    copertura: 0.8, erroreCalibrazione: cal, vsBase: { diff: 0, da: -0.01, a: 0.01, significativa: false },
    vsMigliore: { diff: 0, da: -0.01, a: 0.01, significativa: signif },
  });

  it('scelta: tra i pari vince il più spiegabile, poi il meglio calibrato; esclusi i peggiori in modo credibile', () => {
    expect(scegliModello([met('x', 0.20, 1, 0.05), met('y', 0.19, 2, 0.01), met('z', 0.21, 1, 0.02)]).chiave).toBe('z');
    expect(scegliModello([met('x', 0.25, 1, 0.01, true), met('y', 0.19, 2, 0.01)]).chiave).toBe('y');
    // senza scarti (solo vittorie) non può essere scelto: servono per la differenza canestri
    expect(scegliModello([met('v', 0.18, 1, 0, false, null), met('y', 0.19, 2, 0.01)]).chiave).toBe('y');
  });

  it('qualcunoBatteBase solo con un intervallo che esclude lo zero', () => {
    const a = met('a', 0.2, 1, 0);
    expect(qualcunoBatteBase([a])).toBe(false);
    expect(qualcunoBatteBase([{ ...a, vsBase: { diff: -0.03, da: -0.05, a: -0.01, significativa: true } }])).toBe(true);
  });
});

describe('etichette senza sovrapposizioni', () => {
  const area = { x0: 0, y0: 0, x1: 300, y1: 200 };

  it('due punti vicini: le etichette non si coprono', () => {
    const e = posizionaEtichette([{ id: 'a', x: 100, y: 100, testo: 'Alfa' }, { id: 'b', x: 104, y: 102, testo: 'Beta' }], area);
    const box = (id: string, t: string) => {
      const l = e.get(id)!;
      const w = t.length * 6.6;
      const x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
      return { x0, x1: x0 + w, y0: l.y - 11, y1: l.y + 2 };
    };
    const a = box('a', 'Alfa'), b = box('b', 'Beta');
    expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0).toBe(false);
  });

  it('senza spazio si omette, tranne per i punti obbligatori', () => {
    const stretta = { x0: 0, y0: 0, x1: 20, y1: 20 };
    expect(posizionaEtichette([{ id: 'a', x: 10, y: 10, testo: 'Nome lungo' }], stretta).has('a')).toBe(false);
    expect(posizionaEtichette([{ id: 'a', x: 10, y: 10, testo: 'Nome lungo', obbligatoria: true }], stretta).has('a')).toBe(true);
  });
});

describe('testi della pagina', async () => {
  const { motivazioni, motiviBrevi, originiVerifica, percentuale } = await import('../src/lib/classifica-tempo-sito.ts');
  const nome = (s: string) => s.toUpperCase();
  const base = { forza: 2.4, rangoForza: 5, posizione: 5, restanti: 10, inCasa: 5, calendario: 0, rivali: [] as string[] };

  it('percentuali mai finte allo 0% o al 100%, tranne quando è certo', () => {
    expect(percentuale(0)).toBe('<1%');
    expect(percentuale(0.004)).toBe('<1%');
    expect(percentuale(1)).toBe('>99%');
    expect(percentuale(0.996)).toBe('>99%');
    expect(percentuale(0.426)).toBe('43%');
    expect(percentuale(1, true)).toBe('100%');
    expect(percentuale(0, true)).toBe('0%');
  });

  it('motivi: forza rispetto alla classifica, calendario, rivali', () => {
    expect(motivazioni(base, nome, 15)[0]).toBe('Forza stimata 5ª su 15 (+2,4 punti contro una squadra media), in linea con la classifica.');
    expect(motivazioni({ ...base, rangoForza: 2 }, nome, 15)[0]).toMatch(/risalire/);
    expect(motivazioni({ ...base, rangoForza: 9, forza: -1 }, nome, 15)[0]).toMatch(/^Forza stimata 9ª su 15 \(−1,0 punti.*scendere/);
    expect(motivazioni({ ...base, calendario: 1.2 }, nome, 15)[1]).toBe('Calendario che resta più duro della media (avversarie +1,2 punti): 10 partite da giocare, 5 in casa.');
    expect(motivazioni({ ...base, calendario: -0.9 }, nome, 15)[1]).toMatch(/più facile.*−0,9/);
    expect(motivazioni({ ...base, restanti: 1, inCasa: 0 }, nome, 15)[1]).toBe('Calendario nella media: 1 partita da giocare, 0 in casa.');
    expect(motivazioni({ ...base, rivali: ['x', 'y', 'z'] }, nome, 15)[2]).toBe('Vicine nella stima e ancora da affrontare: X e Y (contano gli scontri diretti).');
    expect(motivazioni({ ...base, restanti: 0 }, nome, 15)).toEqual(['Nessuna partita da giocare: la posizione è quella di oggi.']);
  });

  it('motivi brevi per la tabella', () => {
    expect(motiviBrevi({ ...base, rivali: ['x'] }, nome)).toEqual(['forza 5ª (+2,4), come in classifica', 'calendario medio, 5 in casa su 10', 'vicine: X']);
    expect(motiviBrevi({ ...base, rangoForza: 1, calendario: 1 }, nome)[0]).toBe('forza 1ª (+2,4), meglio della classifica');
    expect(motiviBrevi({ ...base, restanti: 0 }, nome)).toEqual(['nessuna partita da giocare']);
  });

  it('giornate della verifica a ritroso: ogni 2, dalla 4ª alla penultima', () => {
    expect(originiVerifica([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toEqual([4, 6, 8, 10]);
    expect(originiVerifica([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual([5, 7, 9]);
    expect(originiVerifica([1, 2, 3])).toEqual([]);
  });
});
