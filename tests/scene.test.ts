import { describe, expect, it } from 'vitest';
import { POSE } from '../src/lib/sagome.ts';
import {
  ANDAMENTI, EFFETTI, SCATTO, SCENE, chiaviComplete, fermoAttore, fotogrammi, fotogrammiForma, posaA, tracciaPosa, valoreA,
  type Traccia,
} from '../src/lib/scene.ts';

describe('tracce delle scene', () => {
  it('completa le chiavi fino ai bordi e interpola', () => {
    expect(chiaviComplete(5)).toEqual([[0, 5], [1, 5]]);
    expect(chiaviComplete([[0.2, 10], [0.6, 30]])).toEqual([[0, 10], [0.2, 10], [0.6, 30], [1, 30]]);
    const tr: Traccia = [[0.2, 10], [0.6, 30]];
    expect(valoreA(tr, 0)).toBe(10);
    expect(valoreA(tr, 0.4)).toBeCloseTo(20, 9);
    expect(valoreA(tr, 1)).toBe(30);
    expect(() => chiaviComplete([])).toThrow();
  });

  it('le pose cambiano di colpo e una sola è visibile alla volta', () => {
    const pose = [[0, 'corsa-a'], [0.3, 'carica'], [0.5, 'volo']] as const;
    expect(posaA(pose, 0.1)).toBe('corsa-a');
    expect(posaA(pose, 0.3)).toBe('carica');
    expect(posaA(pose, 0.9)).toBe('volo');
    const k = tracciaPosa(pose, 'carica');
    expect(k).toEqual([[0, 0], [0.3 - SCATTO, 0], [0.3, 1], [0.5 - SCATTO, 1], [0.5, 0]]);
    for (const t of [0, 0.2, 0.35, 0.49, 0.6, 1]) {
      const visibili = ['corsa-a', 'carica', 'volo'].filter((n) => valoreA(tracciaPosa(pose, n as 'volo'), t) > 0.5);
      expect(visibili).toEqual([posaA(pose, t)]);
    }
  });

  it('i fotogrammi hanno offset in ordine tra 0 e 1 e andamenti validi', () => {
    const f = fotogrammi([[0.1, 0, 'su'], [0.5, 10, 'giu'], [0.9, 3]], (v) => ({ opacity: v }));
    expect(f.map((x) => x.offset)).toEqual([0, 0.1, 0.5, 0.9, 1]);
    expect(f[1]!.easing).toBe(ANDAMENTI.su);
    expect(f[0]!.easing).toBeUndefined();
  });
});

describe('le scene «highlight»', () => {
  it('sono almeno cinque, con id unici e testi in italiano', () => {
    expect(SCENE.length).toBeGreaterThanOrEqual(5);
    expect(new Set(SCENE.map((s) => s.id)).size).toBe(SCENE.length);
    for (const s of SCENE) {
      expect(s.titolo.length).toBeGreaterThan(3);
      expect(s.descrizione).toMatch(/\.$/);
      expect(s.durata).toBeGreaterThanOrEqual(2000);
      expect(s.durata).toBeLessThanOrEqual(4000);
      expect(s.fermo).toBeGreaterThan(0);
      expect(s.fermo).toBeLessThan(1);
    }
  });

  it('ogni scena ha ferro e retina, id di attore unici e pose esistenti', () => {
    for (const s of SCENE) {
      expect(s.attori.filter((a) => a.tipo === 'ferro')).toHaveLength(1);
      expect(s.attori.filter((a) => a.tipo === 'rete')).toHaveLength(1);
      expect(new Set(s.attori.map((a) => a.id)).size, s.id).toBe(s.attori.length);
      for (const a of s.attori) {
        if (a.tipo === 'atleta') {
          expect(a.pose?.[0]?.[0], `${s.id}/${a.id}`).toBe(0);
          for (const [, n] of a.pose!) expect(POSE[n], n).toBeDefined();
        }
        if (a.tipo === 'scritta') expect(a.testo).toBeTruthy();
      }
    }
  });

  it('tutte le tracce sono in ordine di tempo, dentro la scena, con valori finiti (le Web Animations lo richiedono)', () => {
    for (const s of SCENE) {
      for (const a of s.attori) {
        const tracce = [a.x, a.y, a.r ?? 0, a.sx ?? 1, a.sy ?? 1, a.o ?? 1];
        if (a.pose) {
          for (let i = 1; i < a.pose.length; i++) expect(a.pose[i]![0] - a.pose[i - 1]![0], `${s.id}/${a.id}`).toBeGreaterThan(2 * SCATTO);
          for (const n of new Set(a.pose.map(([, x]) => x))) tracce.push(tracciaPosa(a.pose, n));
        }
        for (const tr of tracce) {
          const offset = fotogrammi(tr, (v) => ({ opacity: v })).map((f) => f.offset);
          for (let i = 1; i < offset.length; i++) expect(offset[i]!, `${s.id}/${a.id}`).toBeGreaterThanOrEqual(offset[i - 1]!);
          expect(offset[0]).toBe(0);
          expect(offset.at(-1)).toBe(1);
          for (const [, v] of chiaviComplete(tr)) expect(Number.isFinite(v)).toBe(true);
        }
        const forma = fotogrammiForma(a);
        for (let i = 1; i < forma.length; i++) expect(forma[i]!.offset).toBeGreaterThan(forma[i - 1]!.offset);
      }
    }
  });

  it('il fermo immagine non mostra gli effetti e ha una posa per ogni figura', () => {
    for (const s of SCENE) {
      for (const a of s.attori) {
        const f = fermoAttore(a, s.fermo);
        if (EFFETTI.includes(a.tipo)) expect(f.o).toBe(0);
        if (a.tipo === 'atleta') expect(f.posa).not.toBeNull();
        expect(f.forma).not.toMatch(/NaN/);
      }
    }
  });

  it('la palla resta dentro il campo disegnato', () => {
    for (const s of SCENE) {
      for (const a of s.attori.filter((x) => x.tipo === 'palla')) {
        for (const [, x] of chiaviComplete(a.x)) expect(x).toBeGreaterThanOrEqual(0), expect(x).toBeLessThanOrEqual(320);
        for (const [, y] of chiaviComplete(a.y)) expect(y).toBeGreaterThanOrEqual(0), expect(y).toBeLessThanOrEqual(136);
      }
    }
  });
});
