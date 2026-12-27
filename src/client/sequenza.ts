/**
 * Il carosello «Highlight» della home (src/components/Highlight.astro): anima le scene di src/lib/scene.ts
 * con le Web Animations (solo transform e opacity) e le fa scorrere una dopo l'altra.
 *
 * Regole di accessibilità (schema WAI-ARIA «carousel»):
 * - lo scorrimento automatico si ferma con il pulsante, con il mouse sopra o con lo stato attivo della tastiera
 *   dentro al carosello; fuori dallo schermo o con la scheda nascosta si ferma anche l'animazione;
 * - mentre scorre da solo la regione è aria-live="off", da fermo «polite»: chi usa un lettore di schermo sente
 *   la scena nuova solo quando l'ha scelta lui;
 * - le scene non attive sono inert e nascoste;
 * - con «riduci movimento» le scene restano nel fermo immagine (nessun movimento dentro le scene), ma le scene
 *   continuano a cambiare da sole, con una sosta più lunga, finché non si preme pausa: è un cambio di immagine
 *   senza movimento e il pulsante di pausa resta sempre disponibile;
 * - il mouse sopra o il focus da tastiera fermano lo scorrimento; il tocco sul telefono e il focus rimasto su un
 *   pulsante dopo un clic con il mouse no (altrimenti la sequenza non ripartirebbe più).
 */
import { SCENE, fotogrammi, fotogrammiForma, tracciaPosa, type Attore, type Fotogramma, type Scena } from '../lib/scene.ts';

/** quanto resta ferma la scena finita prima della successiva */
const SOSTA = 2600;
/** con «riduci movimento» non c'è animazione da aspettare: ogni scena resta ferma più a lungo */
const SOSTA_RIDOTTA = 6500;

const ridotto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function animaScena(svg: SVGSVGElement, s: Scena): Animation[] {
  const opz: KeyframeAnimationOptions = { duration: s.durata, fill: 'both' };
  const tutti = (sel: string) => [...svg.querySelectorAll<SVGGElement>(`[data-a="${sel}"]`)];
  const out: Animation[] = [];
  const anima = (sel: string, k: Fotogramma[]) => {
    for (const el of tutti(sel)) out.push(el.animate(k as Keyframe[], opz));
  };
  for (const a of s.attori as Attore[]) {
    anima(`${a.id}:x`, fotogrammi(a.x, (v) => ({ transform: `translateX(${v}px)` })));
    anima(`${a.id}:y`, fotogrammi(a.y, (v) => ({ transform: `translateY(${v}px)` })));
    anima(`${a.id}:f`, fotogrammiForma(a));
    if (a.o != null) anima(`${a.id}:f`, fotogrammi(a.o, (v) => ({ opacity: v })));
    for (const nome of new Set((a.pose ?? []).map(([, n]) => n))) {
      anima(`${a.id}:posa:${nome}`, fotogrammi(tracciaPosa(a.pose!, nome), (v) => ({ opacity: v })));
    }
  }
  return out;
}

function attivaReel(reel: HTMLElement): void {
  const slides = [...reel.querySelectorAll<HTMLElement>('[data-reel-slide]')];
  const regione = reel.querySelector<HTMLElement>('[data-reel-scene]');
  const gioca = reel.querySelector<HTMLButtonElement>('[data-reel-gioca]');
  const pallini = [...reel.querySelectorAll<HTMLButtonElement>('[data-reel-vai]')];
  if (!slides.length || !regione || !gioca) return;
  const scene = slides.map((el) => SCENE.find((s) => s.id === el.dataset.reelSlide)!);

  let attuale = 0;
  // con «riduci movimento» la sequenza non scorre da sola: parte solo se la si avvia
  let automatico = !ridotto();
  /** l'utente ha premuto pausa: anche l'animazione della scena resta ferma finché non sceglie altro */
  let inPausa = false;
  let sopra = false;
  let dentro = false;
  let visibile = false;
  let animazioni: Animation[] = [];
  let timer = 0;

  // tutte le scene nel DOM, una sola visibile
  slides.forEach((el, i) => {
    el.hidden = false;
    aggiornaSlide(el, i === attuale);
  });
  reel.classList.add('pronto');

  function aggiornaSlide(el: HTMLElement, attiva: boolean): void {
    el.classList.toggle('attiva', attiva);
    el.inert = !attiva;
    if (attiva) el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', 'true');
  }

  const scorre = () => automatico && !sopra && !dentro && visibile && !document.hidden;
  const muove = () => visibile && !document.hidden && !ridotto();

  function aggiornaComandi(): void {
    gioca!.dataset.stato = automatico ? 'gioca' : 'fermo';
    gioca!.setAttribute('aria-label', automatico ? 'Ferma la sequenza' : 'Avvia la sequenza');
    reel.dataset.stato = gioca!.dataset.stato;
    regione!.setAttribute('aria-live', automatico ? 'off' : 'polite');
    pallini.forEach((p, i) => (i === attuale ? p.setAttribute('aria-current', 'true') : p.removeAttribute('aria-current')));
  }

  function fermaTimer(): void {
    clearTimeout(timer);
    timer = 0;
  }
  /** tempo che manca alla scena successiva: il resto dell'animazione più la sosta */
  function rimasto(): number {
    if (ridotto()) return SOSTA_RIDOTTA;
    const fatto = Number(animazioni[0]?.currentTime ?? 0);
    return Math.max(0, scene[attuale]!.durata - fatto) + SOSTA;
  }
  function avviaTimer(): void {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = 0;
      vai(attuale + 1, false);
    }, rimasto());
  }

  /** applica lo stato: animazioni in pausa o in corsa, timer fermo o in corsa */
  function sincronizza(): void {
    const m = muove() && !inPausa;
    for (const a of animazioni) {
      if (m && a.playState === 'paused') a.play();
      else if (!m && a.playState === 'running') a.pause();
    }
    if (scorre()) {
      if (!timer) avviaTimer();
    } else fermaTimer();
  }

  function partiScena(): void {
    for (const a of animazioni) a.cancel();
    animazioni = [];
    if (ridotto()) return;
    const svg = slides[attuale]!.querySelector<SVGSVGElement>('svg');
    if (svg) animazioni = animaScena(svg, scene[attuale]!);
    if (!muove()) for (const a of animazioni) a.pause();
  }

  function vai(i: number, daUtente: boolean): void {
    // scelta dall'utente: la sequenza si ferma su quella scena (e la regione torna ad annunciare i cambi)
    if (daUtente) automatico = false;
    const prima = attuale;
    attuale = (i + slides.length) % slides.length;
    aggiornaSlide(slides[prima]!, prima === attuale);
    aggiornaSlide(slides[attuale]!, true);
    // la scena che esce resta com'è durante la dissolvenza; le animazioni ripartono su quella nuova
    for (const a of animazioni) a.cancel();
    animazioni = [];
    fermaTimer();
    aggiornaComandi();
    if (daUtente) {
      inPausa = false;
      // scelta dall'utente: la scena si gioca una volta, anche se la sequenza è ferma
      const svg = slides[attuale]!.querySelector<SVGSVGElement>('svg');
      if (svg && !ridotto() && visibile) animazioni = animaScena(svg, scene[attuale]!);
    } else partiScena();
    sincronizza();
  }

  gioca.addEventListener('click', () => {
    automatico = !automatico;
    // l'avvio esplicito vince sulla pausa «mouse sopra» o «focus dentro» (tornano al prossimo ingresso)
    if (automatico) { sopra = false; dentro = false; }
    inPausa = !automatico;
    aggiornaComandi();
    if (automatico && !animazioni.length) partiScena();
    sincronizza();
  });
  reel.querySelector('[data-reel-prec]')?.addEventListener('click', () => vai(attuale - 1, true));
  reel.querySelector('[data-reel-succ]')?.addEventListener('click', () => vai(attuale + 1, true));
  pallini.forEach((p, i) => p.addEventListener('click', () => vai(i, true)));

  // solo il mouse ferma lo scorrimento: sul telefono il «pointerleave» può non arrivare mai
  reel.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { sopra = true; sincronizza(); } });
  reel.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { sopra = false; sincronizza(); } });
  // solo il focus da tastiera: dopo un clic il pulsante resta «in focus» ma l'utente non sta navigando da tastiera
  reel.addEventListener('focusin', (e) => { dentro = (e.target as HTMLElement).matches(':focus-visible'); sincronizza(); });
  reel.addEventListener('focusout', (e) => {
    if (!reel.contains(e.relatedTarget as Node | null)) {
      dentro = false;
      sincronizza();
    }
  });
  document.addEventListener('visibilitychange', sincronizza);

  const osserva = new IntersectionObserver(
    ([v]) => {
      const primaVolta = !visibile && !animazioni.length;
      visibile = !!v && v.isIntersecting && v.intersectionRatio >= 0.35;
      if (visibile && primaVolta) partiScena();
      sincronizza();
    },
    { threshold: [0, 0.35] },
  );
  osserva.observe(reel);
  aggiornaComandi();
}

for (const r of document.querySelectorAll<HTMLElement>('[data-reel]')) attivaReel(r);
