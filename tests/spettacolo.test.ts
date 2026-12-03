import { describe, expect, it } from 'vitest';
import { GIRI_PALETTA, fotogrammiPalette, messaggioPalleggi, serieVittorie } from '../src/lib/spettacolo.ts';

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
