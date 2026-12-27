/**
 * Inserti animati a tema basket (miglioramento progressivo: senza JavaScript, o con «riduci movimento»,
 * le pagine restano ferme nella loro versione finale). Nessun attributo style: solo classi e Web Animations API
 * su transform e opacity.
 *
 * - [data-scena] (tiro e inserti delle pagine): la classe .via fa partire l'animazione CSS quando la scena è
 *   sullo schermo; fuori dallo schermo la classe .fuori la mette in pausa.
 * - .sezione e h2.linea: la linea del campo accanto al titolo si disegna quando il titolo entra nello schermo.
 * - [data-palette]: numeri del tabellone che girano come le palette di un tabellone meccanico.
 * - [data-palleggio]: il pallone del piede, da far palleggiare (easter egg).
 * - [data-salti] (calendario): la palla saltella di giornata in giornata fino alla prossima partita.
 * - [data-percorso] (guida): la palla percorre le tappe della strada verso la promozione.
 */
import { fotogrammiPalette, messaggioPalleggi, saltiPalla } from '../lib/spettacolo.ts';

const PALLA_SVG =
  '<svg viewBox="-8 -8 16 16"><circle class="sfera" r="7"/><path class="cuciture" d="M-7 0h14M0-7v14M-4.8-4.8c3 3 3 6.6 0 9.6M4.8-4.8c-3 3-3 6.6 0 9.6"/></svg>';

const PASSO_PALETTA = 55;

const movimentoRidotto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function giraPalette(el: HTMLElement): void {
  const finale = el.textContent ?? '';
  const fotogrammi = fotogrammiPalette(finale);
  if (fotogrammi.length < 2) return;
  // il valore vero resta leggibile dai lettori di schermo; le palette sono solo decorazione
  const vero = document.createElement('span');
  vero.className = 'sr-only';
  vero.textContent = finale;
  const palette = document.createElement('span');
  palette.className = 'palette';
  palette.setAttribute('aria-hidden', 'true');
  const celle = [...finale].map((c) => {
    const s = document.createElement('span');
    s.className = /\d/.test(c) ? 'paletta' : 'fisso';
    s.textContent = c;
    return s;
  });
  palette.append(...celle);
  el.replaceChildren(vero, palette);
  let f = 0;
  const avanti = () => {
    const riga = [...fotogrammi[f]!];
    celle.forEach((s, i) => {
      if (s.className !== 'paletta' || s.textContent === riga[i]) return;
      s.textContent = riga[i]!;
      s.animate([{ transform: 'perspective(14em) rotateX(-75deg)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], {
        duration: PASSO_PALETTA, easing: 'ease-out',
      });
    });
    f++;
    if (f < fotogrammi.length) setTimeout(avanti, PASSO_PALETTA);
    else setTimeout(() => (el.textContent = finale), PASSO_PALETTA);
  };
  // si parte dal primo fotogramma
  celle.forEach((s, i) => (s.textContent = fotogrammi[0]![i]!));
  setTimeout(avanti, 120);
}

/** Calendario: la palla parte dalla prima giornata e tocca ogni tacca fino alla prossima partita. */
function saltella(g: SVGGElement): void {
  const xs = JSON.parse(g.dataset.salti ?? '[]') as number[];
  const sx = g.querySelector<SVGGElement>('.sx');
  const sy = g.querySelector<SVGGElement>('.sy');
  if (xs.length < 2 || !sx || !sy) return;
  const { x, y } = saltiPalla(xs, Number(g.dataset.terra), Number(g.dataset.alto));
  // circa un quinto di secondo per salto, al massimo tre secondi in tutto
  const durata = Math.min(3000, xs.length * 200);
  sx.animate(x, { duration: durata, fill: 'backwards' });
  sy.animate(y, { duration: durata, fill: 'backwards' });
}

/** Guida: la palla rimbalza da una tappa all'altra; ogni tappa toccata si accende. */
function percorri(ol: HTMLElement): void {
  const tappe = [...ol.querySelectorAll<HTMLElement>('.ordine')];
  if (tappe.length < 2) return;
  const box = ol.getBoundingClientRect();
  const palla = document.createElement('span');
  palla.className = 'palla-percorso';
  palla.setAttribute('aria-hidden', 'true');
  palla.innerHTML = PALLA_SVG;
  ol.append(palla);
  const lato = palla.getBoundingClientRect().width;
  // centro di ogni cerchio, in coordinate dell'elenco; la palla si appoggia sopra il cerchio
  const punti = tappe.map((t) => {
    const r = t.getBoundingClientRect();
    return { x: r.left - box.left + r.width / 2 - lato / 2, y: r.top - box.top - lato * 0.7 };
  });
  const passo = 650;
  const k: Keyframe[] = [];
  punti.forEach((p, i) => {
    k.push({ offset: i / (punti.length - 1), transform: `translate(${p.x}px, ${p.y}px)`, easing: 'cubic-bezier(0.33, 0.66, 0.66, 1)' });
    const q = punti[i + 1];
    if (q) {
      const alto = Math.min(p.y, q.y) - 30;
      k.push({ offset: (i + 0.5) / (punti.length - 1), transform: `translate(${(p.x + q.x) / 2}px, ${alto}px)`, easing: 'cubic-bezier(0.33, 0, 0.66, 0.34)' });
    }
  });
  const durata = passo * (punti.length - 1);
  palla.animate(k, { duration: durata, fill: 'forwards' });
  tappe.forEach((t, i) => {
    setTimeout(() => {
      t.classList.add('toccata');
      t.animate([{ transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' });
    }, i * passo);
  });
}

function attivaPalleggio(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-palleggio]')) {
    const palla = b.querySelector<SVGElement>('svg');
    const uscita = document.getElementById(b.getAttribute('aria-controls') ?? '');
    let n = 0;
    let ultimo = 0;
    b.addEventListener('click', () => {
      const ora = Date.now();
      // dopo una pausa lunga si ricomincia a contare
      n = ora - ultimo > 4000 ? 1 : n + 1;
      ultimo = ora;
      if (uscita) uscita.textContent = messaggioPalleggi(n);
      if (n >= 24) n = 0;
      if (!palla || movimentoRidotto() || !palla.animate) return;
      // palleggio: la palla scende, si schiaccia sul parquet e torna in mano
      palla.animate(
        [
          { transform: 'none', easing: 'cubic-bezier(0.5, 0, 1, 1)' },
          { transform: 'translateY(0.9rem) scale(1.12, 0.84)', offset: 0.45, easing: 'cubic-bezier(0, 0, 0.5, 1)' },
          { transform: 'translateY(-0.25rem)', offset: 0.8 },
          { transform: 'none' },
        ],
        { duration: 420 },
      );
    });
  }
}

export function attivaScene(): void {
  attivaPalleggio();
  if (movimentoRidotto() || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
  document.documentElement.classList.add('scena-pronta');

  const scene = [...document.querySelectorAll<HTMLElement>('[data-scena]')];
  const titoli = [...document.querySelectorAll<HTMLElement>('.sezione, h2.linea')];
  const palette = [...document.querySelectorAll<HTMLElement>('[data-palette]')];
  const salti = [...document.querySelectorAll<SVGGElement>('[data-salti]')];
  const percorsi = [...document.querySelectorAll<HTMLElement>('[data-percorso]')];

  const unaVolta = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        if (!v.isIntersecting) continue;
        unaVolta.unobserve(v.target);
        const el = v.target as HTMLElement;
        if (el.hasAttribute('data-palette')) giraPalette(el);
        else if (el.hasAttribute('data-salti')) saltella(el as unknown as SVGGElement);
        else if (el.hasAttribute('data-percorso')) percorri(el);
        else el.classList.add('via');
      }
    },
    { threshold: 0.1 },
  );
  for (const el of [...titoli, ...palette, ...(salti as unknown as HTMLElement[])]) unaVolta.observe(el);
  // il percorso parte quando se ne vede buona parte
  const percorso = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        if (!v.isIntersecting) continue;
        percorso.unobserve(v.target);
        percorri(v.target as HTMLElement);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of percorsi) percorso.observe(el);

  // le scene partono quando se ne vede buona parte, e restano in pausa mentre sono fuori dallo schermo
  const visibili = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        const el = v.target as HTMLElement;
        el.classList.toggle('fuori', !v.isIntersecting);
        // metà dell'elemento, oppure metà dello schermo se l'elemento è più alto (zoom al 400%)
        if (v.isIntersecting && (v.intersectionRatio >= 0.5 || v.intersectionRect.height >= innerHeight * 0.5)) el.classList.add('via');
      }
    },
    { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5] },
  );
  for (const s of scene) visibili.observe(s);
}
