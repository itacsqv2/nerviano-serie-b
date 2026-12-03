/**
 * Segnapunti della pagina «Partita in corso» (src/pages/partita-in-corso.astro).
 * L'HTML c'è già: qui si leggono i dati da <script type="application/json" id="dati-segnapunti">,
 * si tiene lo stato in localStorage (niente cookie, niente richieste di rete) e si aggiornano i testi.
 * I calcoli sono in src/lib/partita-in-corso.ts.
 */
import { f1, oggiRoma } from '../lib/formato.ts';
import {
  CHIAVE_ARCHIVIO, aggiungiPunti, bonus, cambiaContatore, controllaRilevazione, durataQuarto, frazione, nomeFrazione,
  nomeQuarto, normalizzaStato, parziali, proiezione, riepilogo, ritmo, scarto, statoVuoto, timeoutDisponibili, ultima,
  type GiocatoreSegnapunti, type Lato, type Parziale, type Stato,
} from '../lib/partita-in-corso.ts';

interface Medie { fatti: number | null; subiti: number | null }
interface PartitaDati {
  id: string;
  data: string;
  giocata: boolean;
  avversaria: { breve: string; sigla: string };
  medie: Record<Lato, Medie>;
}
interface DatiPagina {
  predefinita: string | null;
  rif: { breve: string; sigla: string };
  partite: PartitaDati[];
  giocatori: GiocatoreSegnapunti[];
}

const radice = document.getElementById('segnapunti');
const datiEl = document.getElementById('dati-segnapunti');

if (radice && datiEl) avvia(radice, JSON.parse(datiEl.textContent ?? '{}') as DatiPagina);

function avvia(radice: HTMLElement, dati: DatiPagina): void {
  const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector<T>(sel);
  const $$ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll<T>(sel)];
  const v = (nome: string) => $$(`[data-v="${nome}"]`, radice);
  const scrivi = (nome: string, testo: string) => v(nome).forEach((el) => (el.textContent = testo));
  const conSegno = (x: number | null) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${f1(Math.abs(x)).replace(',0', '')}`);

  // ---------------------------------------------------------------- stato
  const leggi = (): Stato => {
    try {
      return normalizzaStato(JSON.parse(localStorage.getItem(CHIAVE_ARCHIVIO) ?? 'null'));
    } catch {
      return statoVuoto();
    }
  };
  let stato = leggi();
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
  const haDati = () => stato.rilevazioni.length > 0 || Object.values(stato.punti).some((x) => x > 0);
  scelta?.addEventListener('change', () => {
    if (scelta.value === stato.partita) return;
    if (haDati() && !confirm('Cambiando partita il segnapunti si azzera. Continuare?')) {
      scelta.value = stato.partita ?? '';
      return;
    }
    cambia(statoVuoto(scelta.value));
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
    if (fNoi.value === '' || fLoro.value === '') {
      scrivi('errore', 'Inserisci il punteggio di tutte e due le squadre.');
      return;
    }
    const errore = controllaRilevazione(nuova, stato.rilevazioni);
    scrivi('errore', errore ?? '');
    if (errore) return;
    // a fine quarto si passa al successivo, così falli e sospensioni seguono la partita
    const prossimo = nuova.minuto >= durataQuarto(nuova.quarto) && nuova.quarto < 6 ? nuova.quarto + 1 : nuova.quarto;
    cambia({ ...stato, rilevazioni: [...stato.rilevazioni, nuova], quarto: Math.max(stato.quarto, nuova.quarto), finita: false });
    if (prossimo !== nuova.quarto) scegliQuarto(prossimo);
  });

  // ---------------------------------------------------------------- pulsanti
  radice.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || !radice.contains(b)) return;
    const riga = b.closest<HTMLElement>('[data-giocatore]');
    if (riga && b.dataset.punti) {
      cambia(aggiungiPunti(stato, riga.dataset.giocatore!, Number(b.dataset.punti)));
      return;
    }
    const lato = b.closest<HTMLElement>('[data-lato]')?.dataset.lato as Lato | undefined;
    if (lato && b.dataset.contatore) {
      cambia(cambiaContatore(stato, b.dataset.contatore as 'falli' | 'timeout', lato, Number(b.dataset.delta)));
      return;
    }
    switch (b.dataset.azione) {
      case 'quarto-meno': cambia({ ...stato, quarto: Math.max(1, stato.quarto - 1) }); break;
      case 'quarto-piu': cambia({ ...stato, quarto: Math.min(6, stato.quarto + 1) }); break;
      case 'annulla-lettura': cambia({ ...stato, rilevazioni: stato.rilevazioni.slice(0, -1) }); break;
      case 'fine':
        cambia({ ...stato, finita: true });
        $('[data-v="riepilogo"]', radice)?.focus();
        break;
      case 'riprendi': cambia({ ...stato, finita: false }); break;
      case 'azzera':
        if (confirm('Azzerare punteggi, punti dei giocatori, falli e sospensioni di questa partita?')) {
          cambia(statoVuoto(stato.partita));
          scegliQuarto(1);
          form.reset();
          scrivi('errore', '');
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

    // giocatori
    let somma = 0;
    for (const riga of $$('[data-giocatore]', radice)) {
      const g = dati.giocatori.find((x) => x.id === riga.dataset.giocatore);
      const pt = stato.punti[riga.dataset.giocatore!] ?? 0;
      somma += pt;
      const out = $('[data-v-g="punti"]', riga);
      if (out) out.textContent = String(pt);
      const sc = $('[data-v-g="scarto"]', riga);
      if (sc) sc.textContent = pt ? `${conSegno(scarto(pt, g?.media ?? null))} sulla media` : 'non ha ancora segnato';
      riga.classList.toggle('sopra', g?.media != null && pt > g.media);
    }
    scrivi('totale-giocatori', `Somma dei giocatori: ${somma}${u ? ` su ${u.noi} di squadra` : ''}`);

    // falli e sospensioni del quarto in corso
    scrivi('quarto-corrente', nomeQuarto(stato.quarto));
    const fr = frazione(stato.quarto);
    for (const box of $$('[data-lato]', radice)) {
      const lato = box.dataset.lato as Lato;
      const bo = bonus(stato.falli[lato], stato.quarto);
      const f = $('[data-v-lato="falli"]', box);
      if (f) f.textContent = String(bo.falli);
      const bonusEl = $('[data-v-lato="bonus"]', box);
      if (bonusEl) bonusEl.hidden = !bo.inBonus;
      const t = $('[data-v-lato="timeout"]', box);
      if (t) t.textContent = `${stato.timeout[lato][fr] ?? 0}/${timeoutDisponibili(fr)}`;
      const fz = $('[data-v-lato="frazione"]', box);
      if (fz) fz.textContent = nomeFrazione(fr);
    }

    // riepilogo
    v('riepilogo').forEach((el) => (el.hidden = !stato.finita));
    if (stato.finita) {
      const r = riepilogo(stato, dati.giocatori);
      scrivi('r-finale', r.finale ? `${dati.rif.breve} ${r.finale.noi}–${r.finale.loro} ${avv}` : 'Nessun punteggio inserito');
      const tr = $('[data-v="r-parziali"]', radice);
      if (tr) righeParziali(tr, r.parziali);
      const ol = $('[data-v="r-marcatori"]', radice);
      ol?.replaceChildren(
        ...r.marcatori.map((m) => {
          const li = document.createElement('li');
          li.textContent = `${m.nome}: ${m.punti} punti${m.scarto != null ? ` (${conSegno(m.scarto)} sulla media di ${f1(m.media)})` : ''}`;
          return li;
        }),
      );
      const note = [
        r.nonAttribuiti != null && r.nonAttribuiti > 0 ? `${r.nonAttribuiti} punti di squadra non attribuiti a un giocatore.` : '',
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
