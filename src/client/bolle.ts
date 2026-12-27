/**
 * Il grafico «Attacco e difesa» della classifica (src/components/GraficoAttaccoDifesa.astro) giornata per giornata:
 * le bolle si spostano da sole da una giornata alla successiva, in loop. Miglioramento progressivo: senza JS resta
 * l'ultima giornata ferma. I dati sono in <script type="application/json" data-bolle-dati>.
 *
 * Regole (le stesse del carosello di src/client/sequenza.ts):
 * - pulsante per fermare e riprendere; il cursore delle giornate si usa anche da tastiera (frecce, Home, Fine)
 *   e scegliere una giornata ferma la riproduzione;
 * - il mouse sopra o il focus da tastiera (solo :focus-visible) fermano lo scorrimento; il tocco sul telefono e il
 *   focus rimasto su un pulsante dopo un clic no; fuori dallo schermo o con la scheda nascosta si ferma tutto;
 * - mentre scorre da solo la giornata non viene annunciata (aria-live="off"), da fermo sì («polite»);
 * - con «riduci movimento» le bolle saltano da una giornata all'altra senza spostarsi, con una sosta più lunga,
 *   e il pulsante di pausa resta sempre disponibile.
 */

type Punto = [number, number, number, number, number] | [number, number];
interface Fotogramma {
  g: number;
  titolo: string;
  periodo: string;
  partite: string[];
  punti: Record<string, Punto>;
  /** segnati, subiti, posizione, vinte, perse */
  numeri: Record<string, [number, number, number, number, number]>;
}

const f1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** durata dello spostamento da una giornata all'altra */
const TRANSIZIONE = 900;
/** quanto resta ferma ogni giornata */
const SOSTA = 1300;
/** sosta sull'ultima giornata prima di ricominciare */
const SOSTA_FINE = 4000;
/** con «riduci movimento» nessuno spostamento: ogni giornata resta ferma più a lungo */
const SOSTA_RIDOTTA = 2600;
const ANCORE = ['start', 'middle', 'end'];

const ridotto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const morbido = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function attiva(fig: HTMLElement): void {
  const json = fig.querySelector<HTMLScriptElement>('[data-bolle-dati]');
  const gioca = fig.querySelector<HTMLButtonElement>('[data-bolle-gioca]');
  const cursore = fig.querySelector<HTMLInputElement>('[data-bolle-cursore]');
  const scia = fig.querySelector<HTMLInputElement>('[data-bolle-scia]');
  const linea = fig.querySelector<SVGPolylineElement>('[data-bolle-scia-linea]');
  const annuncio = fig.querySelector<HTMLElement>('[data-bolle-annuncio]');
  const titolo = fig.querySelector<HTMLElement>('[data-bolle-titolo]');
  const periodo = fig.querySelector<HTMLElement>('[data-bolle-periodo]');
  const partite = fig.querySelector<HTMLElement>('[data-bolle-partite]');
  if (!json || !gioca || !cursore || !linea || !annuncio || !titolo || !periodo || !partite) return;
  const { rif, nomi, fotogrammi } = JSON.parse(json.textContent ?? '{}') as { rif: string; nomi: Record<string, string>; fotogrammi: Fotogramma[] };
  if (!fotogrammi?.length) return;

  const squadre = [...fig.querySelectorAll<SVGAElement>('a[data-squadra]')].map((a) => ({
    a,
    s: a.dataset.squadra!,
    cerchio: a.querySelector('circle.punto')!,
    tocco: a.querySelector('circle.tocco'),
    testo: a.querySelector('text')!,
    tooltip: a.querySelector('title')!,
  }));
  /** posizioni mostrate ora (servono come partenza dello spostamento) */
  const ora = new Map<string, [number, number]>();
  for (const q of squadre) ora.set(q.s, [Number(q.cerchio.getAttribute('cx')), Number(q.cerchio.getAttribute('cy'))]);

  let attuale = fotogrammi.length - 1;
  // con «riduci movimento» il grafico non scorre da solo: parte solo se lo si avvia
  let automatico = !ridotto();
  let sopra = false;
  let dentro = false;
  let visibile = false;
  let partito = false;
  let timer = 0;
  let raf = 0;

  const scorre = () => automatico && !sopra && !dentro && visibile && !document.hidden;

  function aggiornaComandi(): void {
    gioca!.dataset.stato = automatico ? 'gioca' : 'fermo';
    gioca!.setAttribute('aria-label', automatico ? "Ferma l'animazione" : "Avvia l'animazione");
    annuncio!.setAttribute('aria-live', automatico ? 'off' : 'polite');
  }

  function scriviScia(fino: number, testa?: [number, number]): void {
    const pt = fotogrammi.slice(0, fino + 1).map((f) => f.punti[rif]).filter((p): p is Punto => !!p).map((p) => `${p[0]},${p[1]}`);
    if (testa) pt.push(`${testa[0]},${testa[1]}`);
    linea!.setAttribute('points', pt.join(' '));
  }

  /** testi, etichette e visibilità della giornata i (a spostamento finito) */
  function fissa(i: number): void {
    const f = fotogrammi[i]!;
    titolo!.textContent = f.titolo;
    periodo!.textContent = f.periodo;
    partite!.replaceChildren(...f.partite.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    cursore!.value = String(i);
    cursore!.setAttribute('aria-valuetext', f.titolo);
    for (const q of squadre) {
      const p = f.punti[q.s];
      q.a.classList.toggle('assente', !p);
      if (!p) continue;
      q.cerchio.setAttribute('cx', String(p[0]));
      q.cerchio.setAttribute('cy', String(p[1]));
      q.tocco?.setAttribute('cx', String(p[0]));
      q.tocco?.setAttribute('cy', String(p[1]));
      ora.set(q.s, [p[0], p[1]]);
      const n = f.numeri[q.s];
      q.tooltip.textContent = n
        ? `${nomi[q.s]} dopo la ${f.g}ª giornata: ${f1.format(n[0])} punti segnati e ${f1.format(n[1])} subiti a partita
${n[2]}ª in classifica, vinte ${n[3]} e perse ${n[4]}`
        : nomi[q.s] ?? q.s;
      const conEtichetta = p.length > 4;
      q.testo.classList.toggle('nascosta', !conEtichetta);
      if (conEtichetta) {
        q.testo.setAttribute('x', String(p[2]));
        q.testo.setAttribute('y', String(p[3]));
        q.testo.setAttribute('text-anchor', ANCORE[p[4]!]!);
      }
    }
    scriviScia(i);
    fig.classList.remove('in-moto');
  }

  function fermaTimer(): void {
    clearTimeout(timer);
    timer = 0;
  }
  function avviaTimer(): void {
    fermaTimer();
    const fine = attuale === fotogrammi.length - 1;
    timer = window.setTimeout(() => {
      timer = 0;
      // dall'ultima giornata si riparte dalla prima con un salto (all'indietro non ha senso «spostarsi»)
      vai(fine ? 0 : attuale + 1, !fine);
    }, ridotto() ? SOSTA_RIDOTTA : fine ? SOSTA_FINE : SOSTA);
  }
  function sincronizza(): void {
    if (scorre()) {
      if (!timer && !raf) avviaTimer();
    } else fermaTimer();
  }

  /** porta il grafico alla giornata i: con lo spostamento se `muovi`, altrimenti con un salto */
  function vai(i: number, muovi: boolean): void {
    cancelAnimationFrame(raf);
    raf = 0;
    fermaTimer();
    attuale = i;
    const f = fotogrammi[i]!;
    if (!muovi || ridotto()) {
      fissa(i);
      sincronizza();
      return;
    }
    fig.classList.add('in-moto');
    const da = new Map(ora);
    // le squadre che compaiono ora (prima giornata giocata) partono già al loro posto
    for (const q of squadre) {
      const p = f.punti[q.s];
      if (p && q.a.classList.contains('assente')) {
        q.a.classList.remove('assente');
        da.set(q.s, [p[0], p[1]]);
      }
    }
    const t0 = performance.now();
    const passo = (t: number) => {
      const k = morbido(Math.min(1, (t - t0) / TRANSIZIONE));
      let testa: [number, number] | undefined;
      for (const q of squadre) {
        const p = f.punti[q.s];
        const a = da.get(q.s);
        if (!p || !a) continue;
        const cx = a[0] + (p[0] - a[0]) * k;
        const cy = a[1] + (p[1] - a[1]) * k;
        q.cerchio.setAttribute('cx', cx.toFixed(1));
        q.cerchio.setAttribute('cy', cy.toFixed(1));
        q.tocco?.setAttribute('cx', cx.toFixed(1));
        q.tocco?.setAttribute('cy', cy.toFixed(1));
        if (q.s === rif) testa = [cx, cy];
      }
      scriviScia(Math.max(0, i - 1), testa);
      if (k < 1) raf = requestAnimationFrame(passo);
      else {
        raf = 0;
        fissa(i);
        sincronizza();
      }
    };
    raf = requestAnimationFrame(passo);
  }

  gioca.addEventListener('click', () => {
    automatico = !automatico;
    // l'avvio esplicito vince sulla pausa «mouse sopra» o «focus dentro» (tornano al prossimo ingresso)
    if (automatico) { sopra = false; dentro = false; }
    aggiornaComandi();
    if (automatico && !raf) {
      // da fermo sull'ultima giornata si ricomincia dalla prima
      if (attuale === fotogrammi.length - 1) vai(0, false);
      else vai(attuale + 1, true);
    } else sincronizza();
  });
  cursore.addEventListener('input', () => {
    // scegliere una giornata ferma la riproduzione: l'utente sta guardando quella
    automatico = false;
    aggiornaComandi();
    vai(Number(cursore.value), false);
  });
  scia?.addEventListener('change', () => fig.classList.toggle('senza-scia', !scia.checked));

  fig.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { sopra = true; sincronizza(); } });
  fig.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { sopra = false; sincronizza(); } });
  fig.addEventListener('focusin', (e) => { dentro = (e.target as HTMLElement).matches(':focus-visible'); sincronizza(); });
  fig.addEventListener('focusout', (e) => {
    if (!fig.contains(e.relatedTarget as Node | null)) {
      dentro = false;
      sincronizza();
    }
  });
  document.addEventListener('visibilitychange', sincronizza);

  new IntersectionObserver(
    ([v]) => {
      visibile = !!v && v.isIntersecting && v.intersectionRatio >= 0.35;
      // la prima volta che si vede, si riparte dalla prima giornata
      if (visibile && !partito && automatico) {
        partito = true;
        vai(0, false);
        return;
      }
      sincronizza();
    },
    { threshold: [0, 0.35] },
  ).observe(fig);
  aggiornaComandi();
}

for (const f of document.querySelectorAll<HTMLElement>('[data-bolle]')) attiva(f);
