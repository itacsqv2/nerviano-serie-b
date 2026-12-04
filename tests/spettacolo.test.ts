import { describe, expect, it } from 'vitest';
import {
  GIRI_PALETTA, alFotofinish, fotogrammiPalette, messaggioPalleggi, movimenti, quartoVinto, saltiPalla, serieVittorie, testoMovimento,
} from '../src/lib/spettacolo.ts';

describe('tabellone a palette', () => {
  it('termina sempre sul testo finale e parte da cifre diverse', () => {
    for (const t of ['78', '3ª', '5–4', '78,3', '0', '100']) {
      const f = fotogrammiPalette(t);
      expect(f.at(-1)).toBe(t);
      expect(f[0]).not.toBe(t);
      // tutti i fotogrammi hanno la stessa forma: cambiano solo le cifre
      for (const x of f) {
        expect(x).toHaveLength(t.length);
        expect(x.replace(/\d/g, '#')).toBe(t.replace(/\d/g, '#'));
      }
    }
  });

  it('ogni cifra scorre in ordine, una palette alla volta', () => {
    const f = fotogrammiPalette('07');
    for (let i = 1; i < f.length; i++) {
      for (let k = 0; k < 2; k++) {
        const prima = Number(f[i - 1]![k]);
        const dopo = Number(f[i]![k]);
        expect(dopo === prima || dopo === (prima + 1) % 10).toBe(true);
      }
    }
    // la prima cifra si ferma prima della seconda
    expect(f.findIndex((x) => x[0] === '0')).toBeLessThan(f.findIndex((x) => x[1] === '7'));
    expect(f).toHaveLength(GIRI_PALETTA + 2 + 1);
  });

  it('senza cifre non gira nulla', () => {
    expect(fotogrammiPalette('–')).toEqual(['–']);
    expect(fotogrammiPalette('')).toEqual(['']);
    expect(fotogrammiPalette('12', 0)).toEqual(['12']);
  });
});

describe('serie di vittorie', () => {
  it('trova la serie più lunga, la più recente a parità', () => {
    expect(serieVittorie(['V', 'V', 'P', 'V', 'V', 'V', 'P', 'V'])).toEqual({ migliore: [3, 4, 5], inCorso: 1 });
    expect(serieVittorie(['V', 'V', 'P', 'V', 'V'])).toEqual({ migliore: [3, 4], inCorso: 2 });
  });

  it('riposi e partite da giocare non interrompono la serie', () => {
    expect(serieVittorie(['V', null, 'V', 'V', null, null])).toEqual({ migliore: [0, 2, 3], inCorso: 3 });
  });

  it('casi limite', () => {
    expect(serieVittorie([])).toEqual({ migliore: [], inCorso: 0 });
    expect(serieVittorie(['P', 'P'])).toEqual({ migliore: [], inCorso: 0 });
    expect(serieVittorie([null, null])).toEqual({ migliore: [], inCorso: 0 });
  });
});

describe('palleggi nel piede', () => {
  it('conta e incoraggia', () => {
    expect(messaggioPalleggi(0)).toBe('');
    expect(messaggioPalleggi(1)).toBe('1 palleggio');
    expect(messaggioPalleggi(3)).toBe('3 palleggi');
    expect(messaggioPalleggi(5)).toContain('controllo');
    expect(messaggioPalleggi(10)).toContain('Serie B');
    expect(messaggioPalleggi(24)).toContain('24 secondi');
  });
});

describe('palla che saltella nel calendario', () => {
  it("tocca terra su ogni tacca e sale tra una e l'altra", () => {
    const { x, y } = saltiPalla([20, 60, 100], 100, 10);
    expect(x.map((k) => k.offset)).toEqual([0, 0.5, 1]);
    expect(x.at(-1)!.transform).toBe('translateX(100px)');
    expect(y.map((k) => k.offset)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(y.filter((_, i) => i % 2 === 0).every((k) => k.transform === 'translateY(100px)')).toBe(true);
    // i salti perdono un po' di altezza
    const h = (k: { transform: string }) => Number(/\(([-\d.]+)px\)/.exec(k.transform)![1]);
    expect(h(y[1]!)).toBeLessThan(h(y[3]!));
    expect(h(y[3]!)).toBeLessThan(100);
  });
  it('con una sola tacca la palla sta ferma', () => {
    const { x, y } = saltiPalla([40], 90, 10);
    expect(x.map((k) => k.transform)).toEqual(['translateX(40px)', 'translateX(40px)']);
    expect(y.map((k) => k.offset)).toEqual([0, 1]);
  });
});

describe('frecce-palla in classifica', () => {
  it('conta le posizioni guadagnate e perse', () => {
    const m = movimenti(
      [{ squadra: 'a', posizione: 1 }, { squadra: 'b', posizione: 2 }, { squadra: 'c', posizione: 3 }],
      [{ squadra: 'c', posizione: 1 }, { squadra: 'a', posizione: 2 }, { squadra: 'b', posizione: 3 }, { squadra: 'nuova', posizione: 4 }],
    );
    expect([...m]).toEqual([['c', 2], ['a', -1], ['b', -1]]);
    expect(testoMovimento(2)).toBe('sale di 2 posizioni rispetto alla giornata precedente');
    expect(testoMovimento(-1)).toBe('scende di 1 posizione rispetto alla giornata precedente');
    expect(testoMovimento(0)).toContain('stessa');
  });
});

describe('fotofinish e quarto vinto', () => {
  it('fotofinish solo con scarto da 1 a 3', () => {
    expect(alFotofinish(70, 68)).toBe(true);
    expect(alFotofinish(70, 73)).toBe(true);
    expect(alFotofinish(70, 74)).toBe(false);
    expect(alFotofinish(70, 70)).toBe(false);
    expect(alFotofinish(null, 70)).toBe(false);
  });
  it('festeggia un quarto chiuso avanti una volta sola', () => {
    const q1 = { quarto: 1, minuto: 10, noi: 20, loro: 14 };
    expect(quartoVinto([], [q1])).toEqual({ quarto: 1, scarto: 6 });
    expect(quartoVinto([q1], [q1, { quarto: 2, minuto: 5, noi: 30, loro: 20 }])).toBeNull();
    // secondo quarto perso nel parziale: 38–36 dopo 20–14 vuol dire 18–22
    expect(quartoVinto([q1], [q1, { quarto: 2, minuto: 10, noi: 38, loro: 36 }])).toBeNull();
    // a metà quarto non si festeggia
    expect(quartoVinto([], [{ quarto: 1, minuto: 5, noi: 12, loro: 2 }])).toBeNull();
  });
});
