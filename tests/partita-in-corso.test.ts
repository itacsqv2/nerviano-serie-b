import { describe, expect, it } from 'vitest';
import {
  bonus, cambiaContatore, controllaRilevazione, frazione, minutiGiocati, nomeQuarto, normalizzaStato,
  parziali, proiezione, riepilogo, ritmo, scarto, statoVuoto, stimaSulleMedie, timeoutDisponibili, ultima,
} from '../src/lib/partita-in-corso.ts';

describe('partita in corso: tempo e ritmo', () => {
  it('conta i minuti di gioco, supplementari compresi', () => {
    expect(minutiGiocati(1, 0)).toBe(0);
    expect(minutiGiocati(2, 10)).toBe(20);
    expect(minutiGiocati(4, 10)).toBe(40);
    expect(minutiGiocati(5, 5)).toBe(45);
    expect(minutiGiocati(3, 99)).toBe(30);
    expect(nomeQuarto(3)).toBe('3° quarto');
    expect(nomeQuarto(5)).toBe('1° supplementare');
  });
  it('calcola ritmo a quarto e proiezione a 40 minuti', () => {
    expect(ritmo({ quarto: 2, minuto: 10, noi: 38, loro: 42 })).toEqual({ noi: 19, loro: 21 });
    expect(proiezione({ quarto: 2, minuto: 10, noi: 38, loro: 42 })).toEqual({ noi: 76, loro: 84 });
    expect(proiezione({ quarto: 3, minuto: 5, noi: 50, loro: 40 })).toEqual({ noi: 80, loro: 64 });
    expect(ritmo({ quarto: 1, minuto: 0, noi: 0, loro: 0 })).toBeNull();
    expect(proiezione({ quarto: 5, minuto: 3, noi: 85, loro: 84 })).toEqual({ noi: 85, loro: 84 });
  });
  it('stima sulle medie e scarti', () => {
    expect(stimaSulleMedie(78, 80.4)).toBe(79.2);
    expect(stimaSulleMedie(null, 80)).toBeNull();
    expect(scarto(84, 78.0)).toBe(6);
    expect(scarto(null, 78)).toBeNull();
  });
});

describe('partita in corso: parziali e controlli', () => {
  const ril = [
    { quarto: 1, minuto: 10, noi: 20, loro: 18 },
    { quarto: 2, minuto: 6, noi: 30, loro: 30 },
    { quarto: 2, minuto: 10, noi: 41, loro: 37 },
    { quarto: 3, minuto: 4, noi: 50, loro: 44 },
  ];
  it('ricava i punti di ogni quarto', () => {
    expect(parziali(ril)).toEqual([
      { quarto: 1, noi: 20, loro: 18, completo: true },
      { quarto: 2, noi: 21, loro: 19, completo: true },
      { quarto: 3, noi: 9, loro: 7, completo: false },
    ]);
    expect(ultima([...ril].reverse())).toEqual(ril[3]);
  });
  it('rifiuta letture impossibili', () => {
    expect(controllaRilevazione({ quarto: 3, minuto: 6, noi: 55, loro: 50 }, ril)).toBeNull();
    expect(controllaRilevazione({ quarto: 3, minuto: 6, noi: 45, loro: 50 }, ril)).toMatch(/più basso/);
    expect(controllaRilevazione({ quarto: 3, minuto: 12, noi: 55, loro: 50 }, ril)).toMatch(/da 0 a 10/);
    expect(controllaRilevazione({ quarto: 5, minuto: 6, noi: 90, loro: 90 }, ril)).toMatch(/da 0 a 5/);
    expect(controllaRilevazione({ quarto: 3, minuto: 6, noi: 55.5, loro: 50 }, ril)).toMatch(/intero/);
    // una correzione di una lettura precedente nel tempo si confronta solo con quelle ancora prima
    expect(controllaRilevazione({ quarto: 2, minuto: 2, noi: 22, loro: 20 }, ril)).toBeNull();
  });
});

describe('partita in corso: falli e sospensioni (FIBA)', () => {
  it('bonus dal 5° fallo, supplementari nel 4° quarto', () => {
    expect(bonus([3, 0, 0, 0], 1)).toEqual({ falli: 3, inBonus: false });
    expect(bonus([4, 0, 0, 0], 1)).toEqual({ falli: 4, inBonus: true });
    expect(bonus([0, 0, 0, 2], 6)).toEqual({ falli: 2, inBonus: false });
  });
  it('sospensioni: 2 nel primo tempo, 3 nel secondo, 1 per supplementare', () => {
    expect([1, 2, 3, 4, 5, 6].map(frazione)).toEqual([0, 0, 1, 1, 2, 3]);
    expect([0, 1, 2, 3].map(timeoutDisponibili)).toEqual([2, 3, 1, 1]);
  });
  it('i contatori restano nei limiti', () => {
    let s = statoVuoto('000517');
    for (let i = 0; i < 5; i++) s = cambiaContatore(s, 'timeout', 'noi', 1);
    expect(s.timeout.noi[0]).toBe(2);
    s = cambiaContatore({ ...s, quarto: 5 }, 'falli', 'loro', 1);
    expect(s.falli.loro).toEqual([0, 0, 0, 1]);
    s = cambiaContatore({ ...s, quarto: 5 }, 'timeout', 'loro', 1);
    expect(s.timeout.loro).toEqual([0, 0, 1]);
    s = cambiaContatore(s, 'falli', 'noi', -1);
    expect(s.falli.noi[3]).toBe(0);
  });
});

describe('partita in corso: stato salvato e riepilogo', () => {
  it('non si fida di ciò che trova in localStorage', () => {
    expect(normalizzaStato(null)).toEqual(statoVuoto());
    expect(normalizzaStato({ versione: 3 })).toEqual(statoVuoto());
    expect(normalizzaStato({ versione: 2 })).toEqual(statoVuoto());
    const s = normalizzaStato({
      versione: 1, partita: '<script>', quarto: 3, finita: 'sì',
      rilevazioni: [{ quarto: 1, minuto: 10, noi: 20, loro: 18 }, { quarto: 9, minuto: 1, noi: 1, loro: 1 }, 'x'],
      punti: { 14016: 12, abc: 3, 15: -4 }, falli: { noi: [1, 2, 'x'] }, timeout: 7,
    });
    expect(s.partita).toBeNull();
    expect(s.quarto).toBe(3);
    expect(s.finita).toBe(false);
    expect(s.rilevazioni).toEqual([{ quarto: 1, minuto: 10, noi: 20, loro: 18 }]);
    // migrazione dalla versione 1: i punti dei giocatori si scartano, il resto resta
    expect(s.versione).toBe(2);
    expect('punti' in s).toBe(false);
    expect(s.falli).toEqual({ noi: [1, 2, 0, 0], loro: [0, 0, 0, 0] });
    expect(s.timeout).toEqual({ noi: [0, 0], loro: [0, 0] });
  });
  it('riassume la partita', () => {
    let s = statoVuoto('000517');
    s = { ...s, rilevazioni: [{ quarto: 4, minuto: 10, noi: 81, loro: 68 }, { quarto: 2, minuto: 10, noi: 40, loro: 30 }], falli: { noi: [2, 3, 1, 4], loro: [1, 1, 2, 5] } };
    s = cambiaContatore(s, 'timeout', 'loro', 1);
    const r = riepilogo(s);
    expect(r.finale).toEqual({ quarto: 4, minuto: 10, noi: 81, loro: 68 });
    expect(r.parziali.map((q) => [q.noi, q.loro])).toEqual([[40, 30], [41, 38]]);
    expect(r.falli).toEqual({ noi: 10, loro: 9 });
    expect(r.timeout).toEqual({ noi: 0, loro: 1 });
    expect(riepilogo(statoVuoto()).finale).toBeNull();
  });
});
