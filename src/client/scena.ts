/**
 * Inserti animati a tema basket (miglioramento progressivo: senza JavaScript, o con «riduci movimento»,
 * le pagine restano ferme nella loro versione finale). Nessun attributo style: solo classi e Web Animations API
 * su transform e opacity.
 *
 * - [data-scena] (tiro, schiacciata): la classe .via fa partire l'animazione CSS quando la scena è sullo schermo;
 *   fuori dallo schermo la classe .fuori la mette in pausa. [data-rigioca="id"] la fa ripartire.
 * - .sezione e h2.linea: la linea del campo accanto al titolo si disegna quando il titolo entra nello schermo.
 * - [data-palette]: numeri del tabellone che girano come le palette di un tabellone meccanico.
 * - [data-palleggio]: il pallone del piede, da far palleggiare (easter egg).
 */
import { fotogrammiPalette, messaggioPalleggi } from '../lib/spettacolo.ts';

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

  const unaVolta = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        if (!v.isIntersecting) continue;
        unaVolta.unobserve(v.target);
        const el = v.target as HTMLElement;
        if (el.hasAttribute('data-palette')) giraPalette(el);
        else el.classList.add('via');
      }
    },
    { threshold: 0.1 },
  );
  for (const el of [...titoli, ...palette]) unaVolta.observe(el);

  // le scene partono quando se ne vede buona parte, e restano in pausa mentre sono fuori dallo schermo
  const visibili = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        const el = v.target as HTMLElement;
        el.classList.toggle('fuori', !v.isIntersecting);
        if (v.isIntersecting && v.intersectionRatio >= 0.5) el.classList.add('via');
      }
    },
    { threshold: [0, 0.5] },
  );
  for (const s of scene) visibili.observe(s);

  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rigioca]')) {
    b.addEventListener('click', () => {
      const s = document.getElementById(b.dataset.rigioca!);
      if (!s) return;
      s.classList.remove('via');
      void s.getBoundingClientRect(); // ricalcolo: senza, l'animazione CSS non riparte
      s.classList.add('via');
    });
  }
}
