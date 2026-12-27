/**
 * Segnapunti della pagina «Partita in corso» (src/pages/partita-in-corso.astro).
 * L'HTML c'è già: qui si leggono i dati da <script type="application/json" id="dati-segnapunti">,
 * si tiene lo stato in localStorage (niente cookie, niente richieste di rete) e si aggiornano i testi.
 * I calcoli sono in src/lib/partita-in-corso.ts (segnapunti) e src/lib/previsioni.ts (stima aggiornata).
 */
import { f1, oggiRoma } from '../lib/formato.ts';
import {
  CHIAVE_ARCHIVIO, bonus, cambiaContatore, controllaRilevazione, durataQuarto, frazione, inOrdine, nomeFrazione,
  nomeQuarto, normalizzaStato, parziali, proiezione, riepilogo, ritmo, scarto, statoVuoto, timeoutDisponibili, ultima,
  type Lato, type Parziale, type Rilevazione, type Stato,
} from '../lib/partita-in-corso.ts';
import { simula, stimaInCorso } from '../lib/previsioni.ts';
import { quartoVinto } from '../lib/spettacolo.ts';

/** Simulazioni nel browser a ogni punteggio: meno che in build, bastano per l'ordine del punto percentuale. */
const SIMULAZIONI_BROWSER = 4000;

interface Medie { fatti: number | null; subiti: number | null }
interface StimaPre { noi: number; loro: number; sigma: number; rho: number; prob: number }
interface PartitaDati {
  id: string;
  data: string;
  giocata: boolean;
  avversaria: { breve: string; sigla: string };
  medie: Record<Lato, Medie>;
  stima: StimaPre | null;
}
interface DatiPagina {
  predefinita: string | null;
  rif: { breve: string; sigla: string };
  partite: PartitaDati[];
}

const radice = document.getElementById('segnapunti');
const datiEl = document.getElementById('dati-segnapunti');

if (radice && datiEl) avvia(radice, JSON.parse(datiEl.textContent ?? '{}') as DatiPagina);

function avvia(radice: HTMLElement, dati: DatiPagina): void {
  const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector<T>(sel);
  const $$ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll<T>(sel)];
  const v = (nome: string) => $$(`[data-v="${nome}"]`, radice);
  // si scrive solo se il testo cambia: riscrivere un testo uguale in una regione «live» lo farebbe rileggere allo screen reader
  const metti = (el: Element | null, testo: string) => {
    if (el && el.textContent !== testo) el.textContent = testo;
  };
  const scrivi = (nome: string, testo: string) => v(nome).forEach((el) => metti(el, testo));
  const conSegno = (x: number | null) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${f1(Math.abs(x)).replace(',0', '')}`);

  const pc = (x: number) => (x < 0.01 ? "meno dell'1%" : x > 0.99 ? 'più del 99%' : `${Math.round(x * 100)}%`);

  // ---------------------------------------------------------------- stato
  const leggi = (): Stato => {
    try {
      return normalizzaStato(JSON.parse(localStorage.getItem(CHIAVE_ARCHIVIO) ?? 'null'));
    } catch {
      return statoVuoto();
    }
  };
  let stato = leggi();
  // uno stato della versione 1 (con i punti dei giocatori) è già stato migrato da normalizzaStato: lo si riscrive pulito
  if (stato.partita) {
    try {
      localStorage.setItem(CHIAVE_ARCHIVIO, JSON.stringify(stato));
    } catch {
      // archivio non disponibile: si continua in memoria
    }
  }
  const salva = () => {
    try {
      localStorage.setItem(CHIAVE_ARCHIVIO, JSON.stringify(stato));
    } catch {
      // archivio pieno o disattivato: il segnapunti funziona lo stesso finché la pagina resta aperta
    }
  };
  const cambia = (nuovo: Stato) => {
    stato = nuovo;
    salva();
    disegna();
  };

  // partita: quella salvata, altrimenti la prima di oggi o successiva, altrimenti quella scelta in build
  const oggi = oggiRoma();
  const valida = (id: string | null) => dati.partite.find((p) => p.id === id) ?? null;
  if (!valida(stato.partita)) {
    const prossima = dati.partite.find((p) => p.data >= oggi && !p.giocata) ?? valida(dati.predefinita) ?? dati.partite[0];
    stato = { ...statoVuoto(prossima?.id ?? null) };
    salva();
  }
  const partita = () => valida(stato.partita) ?? dati.partite[0]!;

  // ---------------------------------------------------------------- scelta della partita
  const scelta = $<HTMLSelectElement>('#scegli-partita');
  const mostraPrepartita = () => {
    for (const s of $$('.prepartita')) s.hidden = s.dataset.partita !== stato.partita;
    if (scelta) scelta.value = stato.partita ?? '';
  };
  const haDati = () => stato.rilevazioni.length > 0;
  scelta?.addEventListener('change', () => {
    if (scelta.value === stato.partita) return;
    if (haDati() && !confirm('Cambiando partita il segnapunti si azzera. Continuare?')) {
      scelta.value = stato.partita ?? '';
      return;
    }
    cambia(statoVuoto(scelta.value));
    pulisciModulo();
  });

  // ---------------------------------------------------------------- inserimento del punteggio
  const form = $<HTMLFormElement>('#form-punteggio', radice)!;
  const fMinuto = $<HTMLInputElement>('#f-minuto', radice)!;
  const fNoi = $<HTMLInputElement>('#f-noi', radice)!;
  const fLoro = $<HTMLInputElement>('#f-loro', radice)!;
  let quartoScelto = 1;
  const scegliQuarto = (q: number) => {
    quartoScelto = q;
    for (const b of $$<HTMLButtonElement>('[data-quarto]', form)) b.setAttribute('aria-pressed', String(Number(b.dataset.quarto) === q));
    fMinuto.max = String(durataQuarto(q));
    if (Number(fMinuto.value) > durataQuarto(q)) fMinuto.value = String(durataQuarto(q));
  };
  for (const b of $$<HTMLButtonElement>('[data-quarto]', form)) b.addEventListener('click', () => scegliQuarto(Number(b.dataset.quarto)));
  for (const b of $$<HTMLButtonElement>('[data-minuto]', form)) {
    b.addEventListener('click', () => {
      fMinuto.value = b.dataset.minuto === 'fine' ? String(durataQuarto(quartoScelto)) : String(Math.min(Number(b.dataset.minuto), durataQuarto(quartoScelto)));
    });
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const nuova = { quarto: quartoScelto, minuto: Number(fMinuto.value.replace(',', '.')), noi: Number(fNoi.value), loro: Number(fLoro.value) };
    for (const c of [fMinuto, fNoi, fLoro]) segnaErrore(c, false);
    if (fNoi.value === '' || fLoro.value === '') {
      scrivi('errore', 'Inserisci il punteggio di tutte e due le squadre.');
      // i campi vuoti sono segnati come errati e il focus va sul primo
      const vuoti = [fNoi, fLoro].filter((c) => c.value === '');
      for (const c of vuoti) segnaErrore(c, true);
      vuoti[0]!.focus();
      return;
    }
    const errore = controllaRilevazione(nuova, stato.rilevazioni);
    scrivi('errore', errore ?? '');
    if (errore) return;
    // a fine quarto si passa al successivo, così falli e sospensioni seguono la partita
    const prossimo = nuova.minuto >= durataQuarto(nuova.quarto) && nuova.quarto < 6 ? nuova.quarto + 1 : nuova.quarto;
    const prima = stato.rilevazioni;
    // a fine 4° quarto (o di un supplementare) si va avanti solo se il punteggio è pari
    const quartoFalli = nuova.quarto >= 4 && nuova.noi !== nuova.loro ? nuova.quarto : prossimo;
    cambia({ ...stato, rilevazioni: [...stato.rilevazioni, nuova], quarto: Math.max(stato.quarto, quartoFalli), finita: false });
    festeggia(quartoVinto(prima, stato.rilevazioni));
    if (prossimo !== nuova.quarto) scegliQuarto(prossimo);
  });

  const segnaErrore = (campo: HTMLInputElement, errato: boolean) => {
    if (errato) {
      campo.setAttribute('aria-invalid', 'true');
      campo.setAttribute('aria-describedby', 'errore-punteggio');
    } else {
      campo.removeAttribute('aria-invalid');
      campo.removeAttribute('aria-describedby');
    }
  };
  /** modulo come all'inizio: niente punti, errori o esultanze rimasti dalla partita di prima */
  function pulisciModulo(): void {
    form.reset();
    scegliQuarto(1);
    scrivi('errore', '');
    for (const c of [fMinuto, fNoi, fLoro]) segnaErrore(c, false);
    festeggia(null);
  }

  // esultanza sobria: un quarto appena chiuso con Nerviano avanti nel parziale (il canestro con «ciuff» e una riga)
  function festeggia(q: { quarto: number; scarto: number } | null): void {
    const box = $<HTMLElement>('[data-v="festa-quarto"]', radice);
    if (!box) return;
    box.hidden = !q;
    scrivi('festa-annuncio', q ? `${nomeQuarto(q.quarto)} vinto da ${dati.rif.breve}: +${q.scarto}` : '');
    if (!q) return;
    scrivi('festa-testo', `${nomeQuarto(q.quarto)} vinto da ${dati.rif.breve}: +${q.scarto}`);
    const tiro = $<HTMLElement>('.tiro', box);
    if (tiro) {
      tiro.classList.remove('via');
      void tiro.getBoundingClientRect();
      tiro.classList.add('via');
    }
  }

  // ---------------------------------------------------------------- pulsanti
  radice.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || !radice.contains(b)) return;
    const lato = b.closest<HTMLElement>('[data-lato]')?.dataset.lato as Lato | undefined;
    if (lato && b.dataset.contatore) {
      cambia(cambiaContatore(stato, b.dataset.contatore as 'falli' | 'timeout', lato, Number(b.dataset.delta)));
      return;
    }
    switch (b.dataset.azione) {
      case 'quarto-meno': cambia({ ...stato, quarto: Math.max(1, stato.quarto - 1) }); break;
      case 'quarto-piu': cambia({ ...stato, quarto: Math.min(6, stato.quarto + 1) }); break;
      case 'annulla-lettura':
        cambia({ ...stato, rilevazioni: stato.rilevazioni.slice(0, -1) });
        festeggia(null);
        // senza più punteggi il pulsante sparisce: il focus torna al modulo invece di perdersi
        if (!haDati()) fNoi.focus();
        break;
      case 'fine':
        cambia({ ...stato, finita: true });
        $('[data-v="riepilogo"]', radice)?.focus();
        break;
      case 'riprendi':
        cambia({ ...stato, finita: false });
        // il pulsante appena premuto è sparito con il riepilogo: il focus va su «Fine partita»
        $<HTMLButtonElement>('[data-azione="fine"]', radice)?.focus();
        break;
      case 'azzera':
        if (confirm('Azzerare punteggi, falli e sospensioni di questa partita?')) {
          cambia(statoVuoto(stato.partita));
          pulisciModulo();
        }
        break;
    }
  });

  // ---------------------------------------------------------------- disegno
  const righeParziali = (tbody: HTMLElement, lista: Parziale[]) => {
    tbody.replaceChildren(
      ...lista.map((q) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = `${nomeQuarto(q.quarto)}${q.completo ? '' : ' (in corso)'}`;
        const a = document.createElement('td');
        a.className = 'num';
        a.textContent = String(q.noi);
        const b = document.createElement('td');
        b.className = 'num';
        b.textContent = String(q.loro);
        tr.append(th, a, b);
        return tr;
      }),
    );
  };

  // stima aggiornata: si mescola la stima di prima della partita con il ritmo reale (src/lib/previsioni.ts)
  const cache = new Map<string, { noi: number; loro: number; prob: number; peso: number; restanti: number }>();
  const stimaDopo = (pre: StimaPre, r: Rilevazione) => {
    const chiave = `${stato.partita}|${r.quarto}|${r.minuto}|${r.noi}|${r.loro}`;
    let v = cache.get(chiave);
    if (!v) {
      const st = stimaInCorso(pre, r);
      const sim = simula(st.noi, st.loro, st.sigma, pre.rho, { n: SIMULAZIONI_BROWSER, baseA: r.noi, baseB: r.loro });
      v = { noi: st.noi, loro: st.loro, prob: sim.prob, peso: st.pesoRitmo, restanti: st.minutiRestanti };
      cache.set(chiave, v);
    }
    return v;
  };
  const momento = (r: Rilevazione) => `${nomeQuarto(r.quarto)}, ${r.minuto >= durataQuarto(r.quarto) ? 'fine' : `${f1(r.minuto).replace(',0', '')}'`} (${r.noi}–${r.loro})`;
  const cella = (testo: string, num = true) => {
    const td = document.createElement('td');
    if (num) td.className = 'num';
    td.textContent = testo;
    return td;
  };
  const disegnaStima = (p: PartitaDati, u: Rilevazione | null) => {
    const box = v('stima-live');
    const pre = p.stima;
    box.forEach((el) => (el.hidden = !pre || !u));
    if (!pre || !u) return;
    const ora = stimaDopo(pre, u);
    const finita = ora.restanti === 0;
    scrivi('live-finale', `${dati.rif.breve} ${Math.round(ora.noi)}–${Math.round(ora.loro)} ${p.avversaria.breve}`);
    scrivi('live-prob', pc(ora.prob));
    v('live-barra-noi').forEach((el) => el.setAttribute('width', (ora.prob * 100).toFixed(1)));
    v('live-barra-loro').forEach((el) => {
      el.setAttribute('x', (ora.prob * 100).toFixed(1));
      el.setAttribute('width', ((1 - ora.prob) * 100).toFixed(1));
    });
    const pesoPc = Math.round(ora.peso * 100);
    scrivi(
      'live-spiega',
      finita
        ? 'Tempo finito: la stima coincide con il punteggio inserito (se è pari si va al supplementare).'
        : `Per i ${f1(ora.restanti).replace(',0', '')} minuti che mancano conta per il ${pesoPc}% il ritmo visto finora e per il ${100 - pesoPc}% la stima di prima della partita (${dati.rif.breve} ${Math.round(pre.noi)}–${Math.round(pre.loro)}, ${pc(pre.prob)}). È una stima, non un pronostico.`,
    );
    const tb = $('[data-v="live-storia"]', radice);
    if (!tb) return;
    const righe: HTMLTableRowElement[] = [];
    const prima = document.createElement('tr');
    const th0 = document.createElement('th');
    th0.scope = 'row';
    th0.textContent = 'Prima della palla a due';
    prima.append(th0, cella(`${Math.round(pre.noi)}–${Math.round(pre.loro)}`), cella(pc(pre.prob)));
    righe.push(prima);
    for (const r of inOrdine(stato.rilevazioni)) {
      const x = stimaDopo(pre, r);
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = momento(r);
      tr.append(th, cella(`${Math.round(x.noi)}–${Math.round(x.loro)}`), cella(pc(x.prob)));
      righe.push(tr);
    }
    tb.replaceChildren(...righe);
  };

  function disegna(): void {
    mostraPrepartita();
    const p = partita();
    const avv = p.avversaria.breve;
    scrivi('sigla-loro', p.avversaria.sigla);
    for (const n of ['nome-loro', 'nome-loro-2', 'nome-loro-3', 'nome-loro-4', 'nome-loro-5']) scrivi(n, avv);

    // tabellone e analisi
    const u = ultima(stato.rilevazioni);
    scrivi('noi', String(u?.noi ?? 0));
    scrivi('loro', String(u?.loro ?? 0));
    scrivi('momento', u ? `${nomeQuarto(u.quarto)}, ${u.minuto >= durataQuarto(u.quarto) ? 'fine' : `${f1(u.minuto).replace(',0', '')}' giocati`}` : 'Non ancora iniziata');
    v('analisi-vuota').forEach((el) => (el.hidden = !!u));
    v('analisi').forEach((el) => (el.hidden = !u));
    if (u) {
      const ri = ritmo(u);
      const pr = proiezione(u);
      scrivi('ritmo-noi', ri ? `${dati.rif.breve} ${f1(ri.noi)}` : '—');
      scrivi('ritmo-loro', ri ? `${avv} ${f1(ri.loro)}` : '—');
      scrivi('proiezione', pr ? `${pr.noi}–${pr.loro}` : '—');
      scrivi('scarto-noi', pr ? `${conSegno(scarto(pr.noi, p.medie.noi.fatti))} (media ${f1(p.medie.noi.fatti)})` : '—');
      scrivi('scarto-loro', pr ? `${conSegno(scarto(pr.loro, p.medie.loro.fatti))} (media ${f1(p.medie.loro.fatti)})` : '—');
    }
    const tb = $('[data-v="parziali"]', radice);
    if (tb) righeParziali(tb, parziali(stato.rilevazioni));
    disegnaStima(p, u);

    // falli e sospensioni del quarto in corso
    scrivi('quarto-corrente', nomeQuarto(stato.quarto));
    const fr = frazione(stato.quarto);
    for (const box of $$('[data-lato]', radice)) {
      const lato = box.dataset.lato as Lato;
      const bo = bonus(stato.falli[lato], stato.quarto);
      const f = $('[data-v-lato="falli"]', box);
      metti(f, String(bo.falli));
      // il contenitore del bonus c'è sempre (role="status"): cambia solo il testo, così viene annunciato
      metti($('[data-v-lato="bonus"]', box), bo.inBonus ? 'Bonus: tiri liberi' : '');
      metti($('[data-v-lato="timeout"]', box), `${stato.timeout[lato][fr] ?? 0}/${timeoutDisponibili(fr)}`);
      metti($('[data-v-lato="frazione"]', box), nomeFrazione(fr));
    }

    // riepilogo
    v('riepilogo').forEach((el) => (el.hidden = !stato.finita));
    if (stato.finita) {
      const r = riepilogo(stato);
      scrivi('r-finale', r.finale ? `${dati.rif.breve} ${r.finale.noi}–${r.finale.loro} ${avv}` : 'Nessun punteggio inserito');
      const tr = $('[data-v="r-parziali"]', radice);
      if (tr) righeParziali(tr, r.parziali);
      const pre = p.stima;
      const note = [
        pre && r.finale ? `Prima della partita la stima era ${dati.rif.breve} ${Math.round(pre.noi)}–${Math.round(pre.loro)} ${avv}.` : '',
        `Falli di squadra: ${dati.rif.breve} ${r.falli.noi}, ${avv} ${r.falli.loro}.`,
        `Sospensioni: ${dati.rif.breve} ${r.timeout.noi}, ${avv} ${r.timeout.loro}.`,
        'Riepilogo dei dati inseriti a mano: il risultato ufficiale è quello della FIP.',
      ].filter(Boolean);
      scrivi('r-note', note.join(' '));
    }
  }

  // il modulo propone il quarto dopo l'ultima lettura di fine quarto, altrimenti lo stesso
  const u0 = ultima(stato.rilevazioni);
  scegliQuarto(u0 ? (u0.minuto >= durataQuarto(u0.quarto) && u0.quarto < 6 ? u0.quarto + 1 : u0.quarto) : 1);
  disegna();
}
