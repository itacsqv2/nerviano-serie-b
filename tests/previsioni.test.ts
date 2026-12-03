import { describe, expect, it } from 'vitest';
import {
  MIN_PARTITE, backtest, batte, generatore, marcatoriPrevisti, prevedi, simula, stimaInCorso, stimaModello,
  type PartitaGiocata,
} from '../src/lib/previsioni.ts';

const SQUADRE = ['a', 'b', 'c', 'd', 'e'];

/** Girone finto: «a» segna sempre di più, «e» subisce sempre di più; un po' di rumore deterministico. */
function girone(): PartitaGiocata[] {
  const forza: Record<string, { att: number; dif: number }> = {
    a: { att: 10, dif: 0 }, b: { att: 3, dif: -2 }, c: { att: 0, dif: 0 }, d: { att: -4, dif: 2 }, e: { att: -6, dif: 8 },
  };
  const rnd = generatore(1);
  const out: PartitaGiocata[] = [];
  let k = 0;
  for (const casa of SQUADRE) {
    for (const ospite of SQUADRE) {
      if (casa === ospite) continue;
      const rumore = () => Math.round((rnd() - 0.5) * 8);
      out.push({
        id: String(100000 + k), data: `2026-10-${String(1 + (k % 28)).padStart(2, '0')}`, casa, ospite,
        pt_casa: 78 + forza[casa]!.att + forza[ospite]!.dif + 2 + rumore(),
        pt_ospite: 78 + forza[ospite]!.att + forza[casa]!.dif - 2 + rumore(),
      });
      k++;
    }
  }
  return out;
}

describe('previsioni: modello di attacco e difesa', () => {
  const m = stimaModello(girone(), SQUADRE)!;

  it('con poche partite non stima nulla', () => {
    expect(stimaModello([], SQUADRE)).toBeNull();
    expect(stimaModello(girone().slice(0, MIN_PARTITE - 1), SQUADRE)).toBeNull();
  });

  it('riconosce chi attacca e chi difende meglio, con rating tirati verso la media', () => {
    expect(m.attacco.get('a')!).toBeGreaterThan(m.attacco.get('c')!);
    expect(m.attacco.get('e')!).toBeLessThan(m.attacco.get('c')!);
    expect(m.difesa.get('e')!).toBeGreaterThan(m.difesa.get('a')!);
    // regolarizzazione: il rating stimato è più piccolo di quello vero (10)
    expect(m.attacco.get('a')!).toBeLessThan(10);
    expect(m.campo).toBeGreaterThan(0);
    expect(m.sigma).toBeGreaterThanOrEqual(6);
  });

  it('una squadra senza partite vale la media del girone', () => {
    const conNuova = stimaModello(girone(), [...SQUADRE, 'nuova'])!;
    expect(conNuova.attacco.get('nuova')).toBe(0);
    expect(conNuova.difesa.get('nuova')).toBe(0);
    expect(conNuova.partitePerSquadra.get('nuova')).toBe(0);
  });

  it('i fattori sommano al punteggio atteso e il campo vale ± metà', () => {
    const p = prevedi(m, 'a', 'e');
    for (const lato of [p.casa, p.ospite]) {
      expect(lato.fattori.reduce((s, f) => s + f.punti, 0)).toBeCloseTo(lato.atteso, 9);
    }
    const campoCasa = p.casa.fattori.find((f) => f.chiave === 'campo')!.punti;
    const campoOsp = p.ospite.fattori.find((f) => f.chiave === 'campo')!.punti;
    expect(campoCasa).toBeCloseTo(-campoOsp, 9);
    expect(p.casa.fattori.find((f) => f.chiave === 'forma')!.punti).toBe(0);
    expect(p.casa.atteso).toBeGreaterThan(p.ospite.atteso);
  });

  it('la forma, se usata, sposta la stima', () => {
    const conForma = stimaModello(girone(), SQUADRE, { pesoForma: 1 })!;
    const f = prevedi(conForma, 'a', 'e').casa.fattori.find((x) => x.chiave === 'forma')!.punti;
    expect(Number.isFinite(f)).toBe(true);
  });
});

describe('previsioni: Monte Carlo', () => {
  it('è deterministico con lo stesso seme e cambia con un altro', () => {
    const a = simula(80, 75, 10, 0, { n: 2000, seme: 42 });
    const b = simula(80, 75, 10, 0, { n: 2000, seme: 42 });
    const c = simula(80, 75, 10, 0, { n: 2000, seme: 43 });
    expect(a).toEqual(b);
    expect(a.prob).not.toBe(c.prob);
    const g1 = generatore(5);
    const g2 = generatore(5);
    expect([g1(), g1(), g1()]).toEqual([g2(), g2(), g2()]);
  });

  it('probabilità sensate e intervallo all\'80% intorno all\'atteso', () => {
    const pari = simula(78, 78, 10, 0);
    expect(pari.prob).toBeGreaterThan(0.46);
    expect(pari.prob).toBeLessThan(0.54);
    const netta = simula(90, 70, 10, 0);
    expect(netta.prob).toBeGreaterThan(0.85);
    expect(netta.intervallo.a[0]).toBeLessThan(90);
    expect(netta.intervallo.a[1]).toBeGreaterThan(90);
    expect(netta.intervallo.a[1] - netta.intervallo.a[0]).toBeGreaterThan(20);
  });

  it('a partita finita (nessun minuto restante) il risultato è certo', () => {
    const s = stimaInCorso({ noi: 80, loro: 75, sigma: 10 }, { quarto: 4, minuto: 10, noi: 70, loro: 72 });
    expect(s.minutiRestanti).toBe(0);
    expect(s.sigma).toBe(0);
    expect([s.noi, s.loro]).toEqual([70, 72]);
    const sim = simula(s.noi, s.loro, s.sigma, 0, { baseA: 70, baseB: 72, n: 500 });
    expect(sim.prob).toBe(0);
  });
});

describe('previsioni: durante la partita', () => {
  const pre = { noi: 80, loro: 80, sigma: 11 };
  it('a palla a due coincide con la stima iniziale', () => {
    const s = stimaInCorso(pre, { quarto: 1, minuto: 0, noi: 0, loro: 0 });
    expect(s.pesoRitmo).toBe(0);
    expect([s.noi, s.loro]).toEqual([80, 80]);
    expect(s.sigma).toBeCloseTo(11, 9);
  });
  it('il peso del ritmo reale cresce con i minuti', () => {
    const meta = stimaInCorso(pre, { quarto: 2, minuto: 10, noi: 50, loro: 30 });
    expect(meta.pesoRitmo).toBe(0.5);
    // noi: 50 + 20' × (0,5 × 2 + 0,5 × 2,5) = 95; loro: 30 + 20' × (0,5 × 2 + 0,5 × 1,5) = 65
    expect(meta.noi).toBeCloseTo(95, 9);
    expect(meta.loro).toBeCloseTo(65, 9);
    const dopo = stimaInCorso(pre, { quarto: 4, minuto: 5, noi: 70, loro: 60 });
    expect(dopo.pesoRitmo).toBeGreaterThan(meta.pesoRitmo);
    expect(dopo.sigma).toBeLessThan(meta.sigma);
  });
  it('nei supplementari conta la fine del supplementare', () => {
    const s = stimaInCorso(pre, { quarto: 5, minuto: 2, noi: 82, loro: 82 });
    expect(s.minutiRestanti).toBe(3);
  });
});

describe('previsioni: chi segna di più', () => {
  const campioni = simula(80, 80, 10, 0, { n: 3000 }).campioniA;
  const p = (punti: number[], squadra = 80) => punti.map((x) => ({ punti: x, squadra }));

  it('input vuoti: nessuna stima', () => {
    expect(marcatoriPrevisti([], 9, campioni)).toEqual([]);
    expect(marcatoriPrevisti([{ id: '1', nome: 'Uno', partite: [] }], 9, campioni)).toEqual([]);
    expect(marcatoriPrevisti([{ id: '1', nome: 'Uno', partite: p([10]) }], 9, [])).toEqual([]);
  });

  it('chi ha una sola partita viene tirato verso la quota tipica', () => {
    const r = marcatoriPrevisti(
      [
        { id: '1', nome: 'Costante', partite: p([20, 22, 18, 21, 19, 20, 20, 22, 18]) },
        { id: '2', nome: 'Una volta', partite: p([35]) },
        { id: '3', nome: 'Panchina', partite: p([2, 0, 4, 2, 2, 0, 3, 2, 1]) },
      ],
      9, campioni, { quotaTipica: 0.1 },
    );
    const uno = r.find((g) => g.id === '2')!;
    // 35 punti su 80 = 44%: con la regolarizzazione la quota scende molto
    expect(uno.quota).toBeLessThan(0.2);
    expect(uno.presenza).toBeCloseTo(2 / 11, 9);
    expect(r[0]!.id).toBe('1');
    // somma ≤ 1: in qualche simulazione nessuno dei tre è a referto
    const tot = r.reduce((s, g) => s + g.prob, 0);
    expect(tot).toBeLessThanOrEqual(1 + 1e-9);
    expect(tot).toBeGreaterThan(0.95);
    // presente in 1 partita su 9: anche la probabilità di essere a referto è bassa
    expect(uno.prob).toBeLessThan(r[0]!.prob);
  });

  it('è deterministico', () => {
    const g = [{ id: '1', nome: 'A', partite: p([10, 12]) }, { id: '2', nome: 'B', partite: p([11, 9]) }];
    expect(marcatoriPrevisti(g, 2, campioni)).toEqual(marcatoriPrevisti(g, 2, campioni));
  });
});

describe('previsioni: backtest', () => {
  it('confronta il modello con le due baseline', () => {
    const b = backtest(girone(), SQUADRE)!;
    expect(b.partite).toBe(20);
    expect(b.righe).toHaveLength(20);
    for (const m of [b.modello, b.girone, b.squadre]) {
      expect(m.totale).toBeGreaterThanOrEqual(0);
      expect(m.vincitore).toBeGreaterThanOrEqual(0);
      expect(m.vincitore).toBeLessThanOrEqual(1);
    }
    // su un girone con differenze nette il modello batte almeno la media del girone
    expect(b.modello.margine).toBeLessThan(b.girone.margine);
    expect(b.modello.copertura).toBeGreaterThan(0.5);
    expect(backtest(girone().slice(0, MIN_PARTITE), SQUADRE)).toBeNull();
  });
  it('«batte» chiede di essere meglio su tutto', () => {
    expect(batte({ totale: 9, margine: 12, vincitore: 0.6 }, { totale: 10, margine: 13, vincitore: 0.6 })).toBe(true);
    expect(batte({ totale: 9, margine: 12, vincitore: 0.5 }, { totale: 10, margine: 13, vincitore: 0.6 })).toBe(false);
    expect(batte({ totale: 11, margine: 12, vincitore: 0.7 }, { totale: 10, margine: 13, vincitore: 0.6 })).toBe(false);
  });
});
