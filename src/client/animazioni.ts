/**
 * Animazioni della scheda giocatore (miglioramento progressivo).
 * Senza JavaScript, o con «riduci movimento» attivo, la pagina resta statica con i valori finali già nell'HTML.
 * Si usano le Web Animations API e classi CSS: nessun attributo style (CSP senza 'unsafe-inline').
 *
 * - [data-anima] contenitore: parte quando entra nello schermo (una sola volta);
 * - [data-conta] dentro il contenitore: contatore che sale da zero fino al valore scritto;
 * - .barra (grafici a barre) e .cresce (infografica): crescono dal basso una dopo l'altra; .barra-x da sinistra;
 * - infografica: [data-arco] anello delle presenze che si chiude, .linea che si disegna, .forma del profilo che si apre;
 * - [data-accendi]: elementi che si accendono a catena (striscia di forma);
 * - [data-entrata]: ingresso scenico al caricamento (numero di maglia gigante).
 */
import { leggiNumero, scriviNumero, valoreA } from '../lib/conta.ts';

const DURATA_CONTA = 1100;
const PASSO_BARRE = 70;
const PASSO_LUCI = 140;

function conta(el: HTMLElement, ritardo: number): void {
  const finale = el.textContent ?? '';
  const n = leggiNumero(finale);
  if (!n || n.valore === 0) return;
  // il valore vero resta disponibile ai lettori di schermo per tutta l'animazione
  el.setAttribute('aria-label', finale.trim());
  let inizio: number | null = null;
  const passo = (ora: number) => {
    inizio ??= ora + ritardo;
    const t = (ora - inizio) / DURATA_CONTA;
    if (t < 0) {
      el.textContent = scriviNumero(0, n.decimali, n.suffisso);
    } else if (t < 1) {
      el.textContent = scriviNumero(valoreA(n.valore, n.decimali, t), n.decimali, n.suffisso);
    } else {
      el.textContent = finale;
      el.removeAttribute('aria-label');
      return;
    }
    requestAnimationFrame(passo);
  };
  el.textContent = scriviNumero(0, n.decimali, n.suffisso);
  requestAnimationFrame(passo);
}

function anima(box: HTMLElement): void {
  box.classList.add('animato');
  [...box.querySelectorAll<HTMLElement>('[data-conta]')].forEach((el, i) => conta(el, i * 120));
  const barre = [...box.querySelectorAll<SVGElement>('.barra, .cresce')];
  barre.forEach((b, i) =>
    b.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], {
      duration: 520, delay: 150 + i * PASSO_BARRE, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards',
    }),
  );
  [...box.querySelectorAll<SVGElement>('.barra-x')].forEach((b, i) =>
    b.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: 560, delay: 150 + i * PASSO_BARRE, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards',
    }),
  );
  // le etichette sopra le barre (il massimo) compaiono quando le barre sono salite
  for (const t of box.querySelectorAll<SVGElement>('.etichetta-dato')) {
    t.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
      duration: 300, delay: 150 + barre.length * PASSO_BARRE + 300, easing: 'ease-out', fill: 'backwards',
    });
  }
  const morbido = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  for (const c of box.querySelectorAll<SVGElement>('[data-arco]')) {
    const pieno = Number(c.dataset.arco);
    c.animate([{ strokeDashoffset: pieno, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 1100, delay: 150, easing: morbido, fill: 'backwards' });
  }
  for (const l of box.querySelectorAll<SVGElement>('.linea')) {
    l.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1 }], { duration: 1200, delay: 250, easing: 'ease-in-out', fill: 'backwards' });
  }
  for (const f of box.querySelectorAll<SVGElement>('.forma')) {
    f.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 700, delay: 300, easing: morbido, fill: 'backwards' });
  }
  [...box.querySelectorAll<HTMLElement>('[data-accendi]')].forEach((el, i) =>
    el.animate(
      [
        { opacity: 0.15, filter: 'brightness(0.4)' },
        { opacity: 1, filter: 'brightness(1.8)', offset: 0.6 },
        { opacity: 1, filter: 'brightness(1)' },
      ],
      { duration: 480, delay: 200 + i * PASSO_LUCI, easing: 'ease-out', fill: 'backwards' },
    ),
  );
}

export function attivaAnimazioni(): void {
  const scatole = [...document.querySelectorAll<HTMLElement>('[data-anima]')];
  const entrate = [...document.querySelectorAll<HTMLElement>('[data-entrata]')];
  if (!scatole.length && !entrate.length) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;

  // il numero di maglia sale dal parquet, ruota appena e si posa
  for (const el of entrate) {
    el.animate(
      [
        { transform: 'translateY(45%) rotate(-4deg) scale(1.08)', opacity: 0 },
        { transform: 'translateY(-3%) rotate(0.5deg) scale(1)', opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 900, delay: 100, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
    );
  }

  // le scatole già visibili partono subito; le altre quando entrano nello schermo
  document.documentElement.classList.add('anima-pronta');
  const osservatore = new IntersectionObserver(
    (voci) => {
      for (const v of voci) {
        if (!v.isIntersecting) continue;
        osservatore.unobserve(v.target);
        anima(v.target as HTMLElement);
      }
    },
    // appena la scatola entra nello schermo: una quota dell'elemento non si raggiunge mai se è più alto dello schermo (zoom al 400%)
    { threshold: 0, rootMargin: '0px 0px -15% 0px' },
  );
  for (const s of scatole) osservatore.observe(s);
}
