import { describe, expect, it } from 'vitest';
import { leggiNumero, rallenta, scriviNumero, valoreA } from '../src/lib/conta.ts';
import { f0, f1 } from '../src/lib/formato.ts';

describe('contatori animati', () => {
  it('legge i numeri scritti in italiano', () => {
    expect(leggiNumero('8,5')).toEqual({ valore: 8.5, decimali: 1, suffisso: '' });
    expect(leggiNumero('1163')).toEqual({ valore: 1163, decimali: 0, suffisso: '' });
    expect(leggiNumero('12.345')).toEqual({ valore: 12345, decimali: 0, suffisso: '' });
    expect(leggiNumero(' 11ª ')).toEqual({ valore: 11, decimali: 0, suffisso: 'ª' });
    expect(leggiNumero('—')).toBeNull();
    expect(leggiNumero('')).toBeNull();
  });
  it('riscrive nello stesso formato di formato.ts', () => {
    for (const v of [0, 3.9, 16.3, 21.4]) expect(scriviNumero(v, 1)).toBe(f1(v));
    for (const v of [0, 7, 137, 1163, 12345]) expect(scriviNumero(v, 0)).toBe(f0(v));
    expect(scriviNumero(11, 0, 'ª')).toBe('11ª');
  });
  it('parte da zero e arriva esattamente al valore finale', () => {
    expect(valoreA(8.5, 1, 0)).toBe(0);
    expect(valoreA(8.5, 1, 1)).toBe(8.5);
    expect(valoreA(1163, 0, 2)).toBe(1163);
    expect(Number.isInteger(valoreA(1163, 0, 0.37))).toBe(true);
    expect(rallenta(0.5)).toBeGreaterThan(0.5);
    expect(rallenta(-1)).toBe(0);
  });
});
