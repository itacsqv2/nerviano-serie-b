/**
 * Ricerca dei giocatori: scarica l'indice /cerca.json solo quando serve (al primo focus) e filtra nel browser.
 * Formato dell'indice: [[nome visualizzato, squadra breve, ruolo o "", url]].
 * #cerca-stato (role="status") annuncia quanti giocatori sono stati trovati; #cerca-messaggio mostra «nessun risultato»
 * o l'errore di rete come testo semplice, fuori dalla lista delle opzioni.
 */
type Voce = [string, string, string, string];

const piega = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function attivaCerca(): void {
  const input = document.querySelector<HTMLInputElement>('#cerca-giocatore');
  const lista = document.querySelector<HTMLUListElement>('#cerca-risultati');
  const messaggio = document.querySelector<HTMLElement>('#cerca-messaggio');
  const stato = document.querySelector<HTMLElement>('#cerca-stato');
  if (!input || !lista) return;
  let indice: Promise<Voce[] | null> | null = null;
  let attivo = -1;
  const carica = () =>
    (indice ??= fetch(input.dataset.indice!)
      .then((r) => (r.ok ? (r.json() as Promise<Voce[]>) : Promise.reject(new Error(String(r.status)))))
      .catch(() => {
        indice = null; // al prossimo tentativo si riprova a scaricare l'indice
        return null;
      }));
  const annuncia = (testo: string) => {
    if (stato && stato.textContent !== testo) stato.textContent = testo;
  };
  const avvisa = (testo: string) => {
    lista.hidden = true;
    lista.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    attivo = -1;
    if (messaggio) {
      messaggio.textContent = testo;
      messaggio.hidden = false;
    }
    annuncia(testo);
  };
  const chiudi = () => {
    if (messaggio) messaggio.hidden = true;
    annuncia('');
    lista.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    attivo = -1;
  };
  const evidenzia = (i: number) => {
    const voci = [...lista.querySelectorAll('li')];
    if (lista.hidden || !voci.length) return;
    attivo = (i + voci.length) % voci.length;
    voci.forEach((li, k) => li.setAttribute('aria-selected', String(k === attivo)));
    input.setAttribute('aria-activedescendant', voci[attivo]!.id);
    voci[attivo]!.scrollIntoView({ block: 'nearest' });
  };

  input.addEventListener('focus', () => void carica(), { once: true });
  input.addEventListener('input', async () => {
    const q = piega(input.value.trim());
    if (q.length < 2) return chiudi();
    const parole = q.split(/\s+/);
    const tutti = await carica();
    // nel frattempo il testo è cambiato: questa risposta è vecchia, la gestisce l'evento successivo
    if (q !== piega(input.value.trim())) return;
    if (!tutti) return avvisa('Ricerca non disponibile in questo momento: riprova.');
    const trovati = tutti.filter(([nome]) => parole.every((p) => piega(nome).includes(p))).slice(0, 12);
    if (!trovati.length) return avvisa('Nessun giocatore trovato.');
    if (messaggio) messaggio.hidden = true;
    lista.replaceChildren(
      ...trovati.map(([nome, squadra, ruolo, href], i) => {
        const li = document.createElement('li');
        li.id = `cerca-${i}`;
        li.setAttribute('role', 'option');
        const a = document.createElement('a');
        a.href = href;
        a.tabIndex = -1;
        a.textContent = nome;
        const s = document.createElement('span');
        s.className = 'nota';
        s.textContent = [squadra, ruolo].filter(Boolean).join(' · ');
        a.append(s);
        li.append(a);
        return li;
      }),
    );
    lista.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    // la lista è nuova: nessuna voce è più selezionata
    input.removeAttribute('aria-activedescendant');
    attivo = -1;
    annuncia(`${trovati.length === 1 ? '1 giocatore trovato' : `${trovati.length} giocatori trovati`}: frecce su e giù per scegliere.`);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return chiudi();
    if (lista.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); evidenzia(attivo + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); evidenzia(attivo - 1); }
    else if (e.key === 'Enter' && attivo >= 0) {
      e.preventDefault();
      lista.querySelectorAll('a')[attivo]?.click();
    }
  });
  // il clic su un risultato non toglie il focus al campo: così la lista non si chiude prima che il clic arrivi
  lista.addEventListener('mousedown', (e) => e.preventDefault());
  // uscendo con Tab la lista non resta aperta sopra la pagina
  input.parentElement?.addEventListener('focusout', (e) => {
    if (!input.parentElement?.contains(e.relatedTarget as Node | null)) chiudi();
  });
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Node) || !input.parentElement?.contains(e.target)) chiudi();
  });
}
