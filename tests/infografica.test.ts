import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrasto } from '../src/lib/colori.ts';
import { arricchisciRiga } from '../src/lib/giocatori.ts';
import {
  AMBRA_LED, MINIMO_ACCENTO, MINIMO_PROFILO, PANNELLO, arcoAnello, codiceBarre, coloriInfografica, dettaglio, mescola, percentile,
  percorsoCarriera, profilo, puntiRadar, regolarita, serieMassima, vivacita,
  type DatiProfilo, type PartitaSquadra,
} from '../src/lib/infografica.ts';

const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8');
const [chiaroCss, scuroCss] = css.split('@media (prefers-color-scheme: dark)');
const token = (blocco: string, nome: string) => new RegExp(`--${nome}:\\s*(#[0-9a-f]{6})`, 'i').exec(blocco)?.[1]?.toLowerCase();
const squadre = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'data', 'config', 'squadre.json'), 'utf8')) as { slug: string; colori: { primario: string; secondario: string } | null }[];

describe('colori dell\'infografica', () => {
  it('il pannello e l\'ambra coincidono con i token (--led-sfondo nei due temi, --led)', () => {
    expect(PANNELLO).toEqual([token(chiaroCss!, 'led-sfondo'), token(scuroCss!, 'led-sfondo')]);
    expect(AMBRA_LED).toBe(token(chiaroCss!, 'led'));
  });

  it('mescola e vivacità', () => {
    expect(mescola('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mescola('#123456', '#ffffff', 0)).toBe('#123456');
    expect(vivacita('#111111')).toBe(0);
    expect(vivacita('#ff0000')).toBe(1);
  });

  it('squadra senza colori: null (il componente usa l\'ambra del tabellone)', () => {
    expect(coloriInfografica(null)).toBeNull();
    expect(coloriInfografica(undefined)).toBeNull();
  });

  it('maglia nera e bianca: accento bianco, filetto bianco', () => {
    const c = coloriInfografica({ primario: '#111111', secondario: '#ffffff' })!;
    expect(c.maglia).toBe('#111111');
    expect(c.accento).toBe('#ffffff');
    expect(c.filetto).toBe('#ffffff');
  });

  it('maglia tutta nera: l\'accento diventa leggibile comunque', () => {
    const c = coloriInfografica({ primario: '#000000', secondario: '#101010' })!;
    for (const s of PANNELLO) expect(contrasto(c.accento, s)).toBeGreaterThanOrEqual(MINIMO_ACCENTO);
    expect(c.filetto).toBe(c.accento);
  });

  it('maglia chiara (gialla): si usa il giallo così com\'è, che somiglia all\'ambra', () => {
    const c = coloriInfografica({ primario: '#f2c200', secondario: '#1d3a8a' })!;
    expect(c.accento).toBe('#f2c200');
    expect(c.comeLed).toBe(true);
  });

  it('blu scuro: schiarito mantenendo la tinta (resta più blu che rosso)', () => {
    const c = coloriInfografica({ primario: '#1d3a8a', secondario: '#ffffff' })!;
    expect(c.accento).not.toBe('#1d3a8a');
    const [r, , b] = [1, 3, 5].map((i) => parseInt(c.accento.slice(i, i + 2), 16));
    expect(b!).toBeGreaterThan(r!);
    expect(c.comeLed).toBe(false);
  });

  it('maglia bianca su bianco: accento bianco leggibile', () => {
    const c = coloriInfografica({ primario: '#ffffff', secondario: '#fafafa' })!;
    expect(c.accento).toBe('#ffffff');
  });

  it('tutte le squadre del repository hanno un accento AA sul pannello', () => {
    for (const s of squadre) {
      const c = coloriInfografica(s.colori);
      if (!c) continue;
      for (const sf of PANNELLO) expect(contrasto(c.accento, sf), s.slug).toBeGreaterThanOrEqual(MINIMO_ACCENTO);
    }
  });
});

const partita = (giornata: number, conTabellino = true): PartitaSquadra => ({ id: `00000${giornata}`.slice(-6), giornata, avversaria: 'x', casa: giornata % 2 === 0, conTabellino });

describe('codice a barre e anello', () => {
  it('nessun tabellino: tutte assenti, niente media né migliore', () => {
    const cb = codiceBarre([partita(1), partita(2)], new Map());
    expect(cb.presenze).toBe(0);
    expect(cb.media).toBeNull();
    expect(cb.massimo).toBeNull();
    expect(cb.quota).toBe(0);
    expect(cb.slot.map((s) => s.stato)).toEqual(['assente', 'assente']);
  });

  it('squadra senza partite: quota null', () => {
    const cb = codiceBarre([], new Map());
    expect(cb.quota).toBeNull();
    expect(cb.giocate).toBe(0);
  });

  it('una sola partita', () => {
    const cb = codiceBarre([partita(1)], new Map([['000001', 12]]));
    expect(cb.presenze).toBe(1);
    expect(cb.media).toBe(12);
    expect(cb.slot[0]!.migliore).toBe(true);
    expect(cb.quota).toBe(1);
  });

  it('ordina per giornata, distingue assenze e tabellini mancanti, migliore = prima col massimo', () => {
    const cb = codiceBarre([partita(3), partita(1), partita(2, false), partita(4)], new Map([['000001', 15], ['000003', 8], ['000004', 15]]));
    expect(cb.slot.map((s) => s.giornata)).toEqual([1, 2, 3, 4]);
    expect(cb.slot.map((s) => s.stato)).toEqual(['giocata', 'senza-tabellino', 'giocata', 'giocata']);
    expect(cb.slot.filter((s) => s.migliore).map((s) => s.giornata)).toEqual([1]);
    expect(cb.conTabellino).toBe(3);
    expect(cb.quota).toBe(1);
    expect(cb.media).toBeCloseTo(12.7, 9);
  });

  it('massimo zero: nessuna partita migliore', () => {
    const cb = codiceBarre([partita(1), partita(2)], new Map([['000001', 0], ['000002', 0]]));
    expect(cb.massimo).toBe(0);
    expect(cb.slot.some((s) => s.migliore)).toBe(false);
    expect(dettaglio(cb, null, false)).toBeNull();
  });

  it('arco dell\'anello limitato tra 0 e il giro completo', () => {
    expect(arcoAnello(0.5, 10).pieno).toBeCloseTo(Math.PI * 10, 9);
    expect(arcoAnello(null, 10).pieno).toBe(0);
    expect(arcoAnello(2, 10).pieno).toBeCloseTo(arcoAnello(1, 10).giro, 9);
  });

  it('serie in doppia cifra: un\'assenza la interrompe', () => {
    const cb = codiceBarre([1, 2, 3, 4, 5, 6].map((g) => partita(g)), new Map([['000001', 12], ['000002', 10], ['000004', 11], ['000005', 14], ['000006', 19]]));
    expect(serieMassima(cb.slot)).toEqual({ lunghezza: 3, da: 4, a: 6 });
    expect(serieMassima(codiceBarre([partita(1)], new Map([['000001', 4]])).slot)).toBeNull();
  });
});

const riga = (stagione: string, squadra: string, categoria: string, presenze: number | null, punti: number | null) =>
  arricchisciRiga({ stagione, squadra, categoria, presenze, punti, best: null });

describe('percorso di carriera', () => {
  it('vuoto', () => {
    expect(percorsoCarriera([])).toEqual({ stagioni: [], tappe: [], massimo: 0 });
  });

  it('una voce per stagione: le giovanili non contano se ha giocato da senior; tappe unite', () => {
    const p = percorsoCarriera([
      riga('2023/24', 'A', 'Under 19 Eccellenza', 20, 300),
      riga('2023/24', 'A', 'Serie C', 10, 50),
      riga('2024/25', 'A', 'Serie C', 20, 160),
      riga('2025/26', 'B', 'B Interregionale', 0, 0),
      riga('2022/23', 'A', 'Under 17', 18, 90),
    ]);
    expect(p.stagioni.map((s) => s.stagione)).toEqual(['2022/23', '2023/24', '2024/25', '2025/26']);
    expect(p.stagioni[1]).toMatchObject({ media: 5, presenze: 10, gruppo: 'Serie C e regionali', senior: true });
    expect(p.stagioni[0]).toMatchObject({ media: 5, senior: false, gruppo: 'Giovanili' });
    expect(p.stagioni[3]).toMatchObject({ media: null, presenze: 0, squadra: 'B' });
    expect(p.tappe.map((t) => [t.squadra, t.da, t.a, t.stagioni])).toEqual([['A', '2022/23', '2024/25', 3], ['B', '2025/26', '2025/26', 1]]);
    expect(p.massimo).toBe(8);
  });

  it('due squadre nella stessa stagione: media su tutte, squadra principale = più presenze', () => {
    const p = percorsoCarriera([riga('2024/25', 'X', 'Serie C', 5, 50), riga('2024/25', 'Y', 'Serie B', 15, 150)]);
    expect(p.stagioni).toHaveLength(1);
    expect(p.stagioni[0]).toMatchObject({ media: 10, squadra: 'Y', gruppo: 'Serie B e B Nazionale' });
  });
});

const gioc = (id: number, punti: number[], o: Partial<DatiProfilo> = {}): DatiProfilo => ({ id, punti, quota: 1, esperienza: 50, mediaPrima: null, minorenne: false, ...o });

describe('profilo sul girone', () => {
  const girone = Array.from({ length: 30 }, (_, i) => gioc(i, [i, i + 2, i + 1, i], { quota: (i % 10) / 10, esperienza: i * 10, mediaPrima: i }));

  it('regolarità e percentile', () => {
    expect(regolarita([10, 10, 10])).toBe(1);
    expect(regolarita([0, 0])).toBeNull();
    expect(regolarita([])).toBeNull();
    expect(regolarita([0, 20])!).toBeCloseTo(0.5, 9);
    expect(percentile(5, [1, 2, 3, 4])).toBe(100);
    expect(percentile(0, [1, 2, 3, 4])).toBe(0);
    expect(percentile(2, [1, 2, 3, 4])).toBe(38);
    expect(percentile(3, [])).toBe(50);
  });

  it('mai per i minorenni, mai con meno di MINIMO_PROFILO partite', () => {
    expect(profilo(gioc(99, [10, 10, 10, 10, 10], { minorenne: true }), girone).assi).toBeNull();
    expect(profilo(gioc(99, [10, 12]), girone)).toEqual({ assi: null, motivo: `servono almeno ${MINIMO_PROFILO} partite a referto` });
  });

  it('cinque assi tra 0 e 100 con la crescita, quattro senza', () => {
    const cinque = profilo(gioc(99, [40, 42, 41, 40], { mediaPrima: 10, esperienza: 1000 }), girone);
    expect(cinque.assi?.map((a) => a.chiave)).toEqual(['punti', 'presenze', 'regolarita', 'esperienza', 'crescita']);
    expect(cinque.assi!.find((a) => a.chiave === 'punti')!.percentile).toBe(100);
    if (cinque.assi) expect(cinque.confronto).toBe(30);
    for (const a of cinque.assi!) expect(a.percentile).toBeGreaterThanOrEqual(0), expect(a.percentile).toBeLessThanOrEqual(100);
    const quattro = profilo(gioc(99, [5, 6, 5, 6]), girone);
    expect(quattro.assi?.map((a) => a.chiave)).toEqual(['punti', 'presenze', 'regolarita', 'esperienza']);
  });

  it('girone troppo piccolo: niente profilo', () => {
    expect(profilo(gioc(1, [5, 5, 5, 5]), girone.slice(0, 5)).assi).toBeNull();
  });

  it('vertici del radar: primo asse in alto, valori limitati', () => {
    const v = puntiRadar([100, 0, 150, -10], 50);
    expect(v[0]![0]).toBeCloseTo(0, 9);
    expect(v[0]![1]).toBe(-50);
    expect(v[1]).toEqual([0, 0]);
    expect(Math.hypot(...v[2]!)).toBeCloseTo(50, 1);
  });
});

describe('dettaglio del giocatore', () => {
  const serie = codiceBarre([1, 2, 3, 4].map((g) => partita(g)), new Map([['000001', 12], ['000002', 10], ['000003', 18], ['000004', 4]]));

  it('altezza prima di tutto (anche per i minorenni), solo se plausibile', () => {
    expect(dettaglio(serie, 202, false)).toEqual({ tipo: 'altezza', cm: 202, mancano: 103 });
    expect(dettaglio(serie, 190, true)).toMatchObject({ tipo: 'altezza' });
    expect(dettaglio(serie, 20, false)?.tipo).toBe('serie');
  });

  it('serie in doppia cifra per i maggiorenni, partita migliore per i minorenni', () => {
    expect(dettaglio(serie, null, false)).toEqual({ tipo: 'serie', lunghezza: 3, da: 1, a: 3 });
    expect(dettaglio(serie, null, true)).toMatchObject({ tipo: 'migliore', punti: 18, giornata: 3, volte: 1 });
  });

  it('con una sola partita nessun dettaglio (basta il codice a barre)', () => {
    expect(dettaglio(codiceBarre([partita(1)], new Map([['000001', 9]])), null, false)).toBeNull();
  });
});
