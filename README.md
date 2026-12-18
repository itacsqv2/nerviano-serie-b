# 🏀 Nerviano Basket

Il sito dei tifosi di **Invalves PeB Nerviano** in Serie B Interregionale 2026/27 (Conference Nord, Girone A):
calendario, classifica, la rosa, le avversarie, le schede dei giocatori e i marcatori del girone.

> Pagina non ufficiale curata da un tifoso: non è collegata alla società, alla FIP né a PlayBasket.

Il sito è **statico**: tutte le pagine vengono generate una volta sola, a partire da file JSON salvati in questo repository.
Niente database, niente server, niente cookie. Vercel pubblica il sito a ogni modifica del branch `main`.

---

## Indice

1. [Stato dei lavori](#stato-dei-lavori)
2. [Come è fatto](#come-è-fatto)
3. [Primo avvio sul PC](#primo-avvio-sul-pc)
4. [I comandi](#i-comandi)
5. [Dove stanno i dati](#dove-stanno-i-dati)
6. [Le cose di tutti i giorni](#le-cose-di-tutti-i-giorni)
   - [Aggiornare i dati](#aggiornare-i-dati)
   - [Controllare e approvare una pull request](#controllare-e-approvare-una-pull-request)
   - [Modificare un testo o una scheda](#modificare-un-testo-o-una-scheda)
   - [Correggere un dato o nascondere un giocatore](#correggere-un-dato-o-nascondere-un-giocatore)
   - [Aggiungere una foto](#aggiungere-una-foto)
   - [Cambiare i colori](#cambiare-i-colori)
7. [Se una fonte blocca la pipeline](#se-una-fonte-blocca-la-pipeline)
8. [Cambio di stagione](#cambio-di-stagione)
9. [Prima di rendere pubblico il sito](#prima-di-rendere-pubblico-il-sito)
10. [Domande frequenti](#domande-frequenti)

---

## Stato dei lavori

Il sito è online (Vercel) e si pubblica a ogni merge su `main`. Si lavora su branch separati e pull request.

| Fase | Cosa | Stato |
|---|---|---|
| 1 | Progetto Astro, schemi dei dati, migrazione dal vecchio sito, `npm run valida` | ✅ fatto |
| 2 | Tutte le pagine (home, calendario, classifica, Nerviano, avversarie, giocatori, partite, marcatori, guida, note legali) | ✅ fatto |
| 3 | Grafica: palette, caratteri, tema chiaro e scuro, badge e avatar | ✅ fatto |
| 4 | Pipeline di aggiornamento da FIP e PlayBasket (`npm run aggiorna`) | ✅ fatto e provato dal PC (dai server di GitHub PlayBasket risponde 403, vedi «Aggiornare i dati») |
| 5 | Foto dei giocatori (`npm run foto`) | ✅ fatto |
| 6 | Controlli automatici su GitHub, header di sicurezza, `CLAUDE.md` | ✅ fatto |
| 7 | Aggiornamento automatico dei dati ogni martedì alle 11:30, dal PC (Task Scheduler), con unione automatica della PR se i controlli sono verdi (PR #22 del 8 dicembre unita a mano; primo giro automatico completo: martedì 15 dicembre) | ✅ attivo |

### Revisione grafica

**Revisione 1** (PR #5, unita): più gerarchia e leggibilità — tabellone «prossima partita» in home, striscia della stagione, trattino breve nei punteggi, badge più grandi, scheda giocatore con numeri accanto al grafico.

**Revisione 2 — identità «Palazzetto»** (branch `design/revisione-2`): parquet d'acero, arena nera, tabellone a LED ambra, vernice rossa dell'area e nastro a bordo campo. Font Big Shoulders Display (self-hosted con `@fontsource`) per i titoli, Barlow per il testo.
Regole che restano valide: niente `style` inline né script inline, colori e font solo in `src/styles/tokens.css`, contrasto AA (`npm test`), ogni grafico con la sua tabella, tutto funziona anche senza JavaScript.

| Pagina / parte | Idea grafica | Stato |
|---|---|---|
| Colori e font | Nuova palette chiara (carta e acero) e scura (arena e noce), token LED e parquet, test di contrasto sulle nuove coppie | ✅ fatto |
| Testata e piede | Arena nera, striscia LED ambra, voce attiva accesa; piede con cerchio di centrocampo | ✅ fatto |
| Home | Metà campo in parquet con area dipinta e arco dei tre punti; tabellone LED della prossima partita; numeri chiave come un unico tabellone | ✅ fatto |
| Calendario | «Linea di fondo campo»: scarto di ogni partita sopra/sotto la linea; giornate con numero gigante | ✅ fatto |
| Classifica | Tabellone a LED: punti in cifre ambra, nastro della zona a bordo riga, Nerviano acceso | ✅ fatto |
| Nerviano | Roster come canotte appese nello spogliatoio (colori della squadra, cognome e numero) | ✅ fatto |
| Scheda giocatore | Numero di maglia gigante in contorno dietro al nome; numeri su tabellone LED | ✅ fatto |
| Partita | Tabellone casa (ambra) / ospiti (ciano) e tabellini stile tv | ✅ fatto |
| Avversarie | Schede «scouting report»: fondo arena, banda nei colori della squadra, posizione in cifre LED | ✅ fatto |
| Marcatori | Podio dei primi tre sul tabellone; «linea di tiro» sotto la media | ✅ fatto |
| Guida | Zone come nastro a bordo campo; la strada verso la promozione disegnata sul parquet; date con il giorno in grande | ✅ fatto |
| Controlli: `npm run check`, `npm test`, `npm run valida`, `npm run build` | — | ✅ passati |
| Pull request revisione 2 | PR #7 | ✅ unita |
| Animazioni scheda giocatore (branch `design/animazioni-giocatore`) | Contatori che salgono da zero, barre del grafico che crescono una dopo l'altra, numero di maglia che sale dal parquet, striscia «ultime 5 partite» che si accende a catena. Solo con JavaScript e senza «riduci movimento»: altrimenti la pagina è statica con i valori finali | ✅ PR #8 unita |
| Partita in corso (branch `design/partita-in-corso`) | Segnapunti a mano per seguire la partita dal telefono: prepartita con medie, migliori marcatori e andata; punteggio a fine quarto o a ogni sospensione con ritmo, proiezione a 40' e scarto dalla media (calcoli sulle medie, non pronostici); punti dei giocatori di Nerviano contro la loro media; falli di squadra con bonus e sospensioni (regole FIBA); riepilogo finale. Stato salvato nel browser (`localStorage`) con «Azzera». Senza JavaScript resta il prepartita | ✅ PR #9 unita |
| Previsioni statistiche (branch `design/previsioni`) | Nella pagina «Partita in corso»: punteggio atteso con rating di attacco e difesa regolarizzati (ridge) e fattore campo, intervallo «8 volte su 10» e probabilità di vittoria con 10.000 simulazioni a seme fisso; cascata dei fattori con tabella; chi può segnare di più (quota dei punti con regolarizzazione e presenze); stima che si aggiorna con il punteggio inserito. Nuova pagina «Come funziona la stima» con backtest «lascia fuori una partita» contro due metodi semplici, che dice chiaramente se il modello non li batte. Tolto il segnapunti per giocatore (stato salvato migrato) | ✅ PR #11 unita |
| Animazioni a tema basket (branch `design/animazioni-wow`) | Scene SVG originali animate solo con CSS (transform e opacity): schiacciata in home (rincorsa, stacco, ferro che vibra, onda d'urto, si può rivedere), tiro con «ciuff» della retina, versione piccola accanto all'ultima vittoria e sul tabellone delle partite vinte, tiro sul ferro nella pagina 404. Tabellone a palette sui numeri chiave e sul punteggio, linea del campo che si disegna accanto ai titoli, «tiro da tre» sul primo dei marcatori, serie di vittorie evidenziata, card e pulsanti vivi, pallone del piede da far palleggiare. Partono quando sono sullo schermo e vanno in pausa fuori; senza JS o con «riduci movimento» resta un fermo immagine | ✅ PR #12 unita |
| Animazioni a tema basket 2 (branch `design/animazioni-wow-2`) | Home: «highlight» con cinque scene SVG originali in sequenza (schiacciata, tripla, stoppata, alley-oop, tap-in) con figure generiche (niente volti, nomi o numeri), dissolvenza tra una scena e l'altra, comandi pausa/avanti/indietro e pallini accessibili da tastiera e screen reader, pausa automatica fuori dallo schermo o con la scheda nascosta; senza JavaScript o con «riduci movimento» un fermo immagine. Un inserto per pagina: palla che rimbalza di giornata in giornata fino alla prossima (calendario), frecce-palla per chi sale e scende e podio che si accende (classifica), lavagna dell'allenatore con lo schema che si disegna (Nerviano), badge che entra in campo (avversarie), sirena dei 24" quando la partita finisce di 3 punti o meno (partita), canestro sul primo marcatore (marcatori), palla che percorre la strada verso la promozione (guida), festa sobria per un quarto vinto (partita in corso). Solo transform e opacity, nessuna libreria | ✅ PR #13 unita |
| Infografica del giocatore (branch `design/infografica-giocatore`) | Nella scheda giocatore, un pannello del tabellone nei colori della maglia (accento calcolato in `src/lib/infografica.ts` per avere contrasto AA sul nero, anche con maglie nere, bianche o gialle): anello delle presenze, «codice a barre» dei punti con una barra per partita della squadra (assenze e tabellini mancanti segnati), carriera stagione per stagione con le tappe, profilo a 4–5 assi normalizzato sul girone (solo maggiorenni con almeno 4 partite, con avvertenza) e un dettaglio del giocatore: altezza in scala contro il ferro, serie in doppia cifra o partita migliore. Per i minorenni nessun confronto né profilo; niente download o condivisione. Tabelle con gli stessi dati; senza JS e con «riduci movimento» è statico | ✅ PR #19 unita |
| Classifica nel tempo (branch `design/classifica-tempo`) | «Attacco e difesa» diventa animato: le bolle si spostano giornata per giornata (medie accumulate, la stessa scala per tutte), in loop, con pausa, cursore delle giornate usabile da tastiera, scia di Nerviano e risultati della giornata; «riduci movimento» come il carosello della home; senza JS l'ultima giornata ferma. Nuovo Sankey delle posizioni dopo ogni giornata (classifica ricostruita con le regole FIP, recuperi nella giornata in cui si giocano) con la colonna «Fine (stima)»: distribuzione delle posizioni finali, intervallo all'80%, probabilità per zona e motivi calcolati dai dati. Modello scelto confrontando 7 candidati in walk-forward con bootstrap (nessuno batte «tutte uguali» in modo credibile, e la pagina lo dice); 4.000 stagioni simulate con incertezza sulle forze. Tabelle equivalenti per tutto | ✅ PR #24 unita |
| Regole, menu e carosello (branch `design/regole-menu-reel`) | Guida: nuova sezione «Come si calcolano i punti» (in campo, in classifica con esempio calcolato su Nerviano, pari punti, punti dei giocatori, risultati a tavolino). Segnapunti come terza voce del menu. Il carosello della home scorre da solo anche con «riduci movimento» (senza movimento, sosta più lunga), non si ferma con un tocco sul telefono né dopo un clic: pausa solo con mouse sopra o focus da tastiera | ✅ PR #21 unita |

**Dati al 8 dicembre 2026:** 11 giornate giocate (76 partite su 210), Nerviano 7ª con 10 punti (5 vittorie, 5 sconfitte). Controlli: 305 test, `npm run valida` con 5 avvisi (tabellini parziali o assenti, nessuno bloccante).

*Ultimo aggiornamento del registro: 8 dicembre 2026.*

---

## Come è fatto

```
FIP (calendario, risultati, classifica)  ─┐
                                          ├─►  npm run aggiorna  ─►  data/auto/*.json  ─┐
PlayBasket (rose, tabellini, carriere)   ─┘                                            ├─►  npm run build  ─►  dist/  ─►  Vercel
                                       testi e correzioni scritti a mano: data/manuale/ ─┘
```

- **Astro** genera le pagine HTML. Nel browser gira solo un po' di JavaScript (circa 2 KB) per ordinare le tabelle,
  filtrare il calendario, cercare un giocatore e calcolare «tra quanti giorni» c'è la prossima partita.
- I **dati** sono file JSON in `data/`, controllati da schemi (zod) prima di ogni build: se un file non è valido, la build si ferma.
- I **grafici** sono disegni SVG preparati in build: nessuna libreria grafica viene scaricata dal browser.
- I **caratteri** (Barlow e Barlow Condensed) sono ospitati dal sito stesso: nessuna chiamata a Google.

### Le cartelle

| Cartella | Cosa contiene |
|---|---|
| `data/config/` | Stagione, squadre e impostazioni del sito. Scritti a mano |
| `data/auto/` | Partite, classifica FIP, giocatori, rose, tabellini, carriere. Li scrive **solo** la pipeline |
| `data/manuale/` | Schede di scouting, note sulle squadre, storia, guida, correzioni, foto. Scritti a mano (o da Claude Code su richiesta) |
| `src/` | Il sito: pagine, componenti, stili, calcoli |
| `src/styles/tokens.css` | **Tutti** i colori e i caratteri del sito |
| `scripts/` | Pipeline di aggiornamento, validazione, migrazione, foto |
| `tests/` | Test automatici (le pagine di esempio di FIP e PlayBasket sono in `tests/fixtures/`, senza dati personali) |
| `.github/workflows/` | `ci.yml` (controlli a ogni push) e `aggiorna-dati.yml` (il pulsante «Aggiorna dati») |
| `CLAUDE.md` | Le regole del progetto per Claude Code |
| `legacy/` | Copia del vecchio progetto, solo sul PC (non va su GitHub) |

---

## Primo avvio sul PC

Servono [Node.js 24](https://nodejs.org/) e Git.

```powershell
git clone https://github.com/itacsqv2/nerviano-serie-b.git
cd nerviano-serie-b
npm ci                    # installa le dipendenze (la prima volta ci mette un po')
npm run dev               # apre il sito in locale
```

Poi apri **http://localhost:4321** nel browser. Ogni modifica ai file si vede subito.
Per fermare il sito premi `Ctrl+C` nel terminale.

---

## I comandi

| Comando | A cosa serve |
|---|---|
| `npm run dev` | Sito in locale, si aggiorna mentre modifichi |
| `npm run build` | Costruisce il sito definitivo in `dist/` |
| `npm run preview` | Mostra il sito costruito con `build`, come sarà online |
| `npm run valida` | Controlla tutti i JSON e la coerenza dei dati (vedi sotto) |
| `npm test` | Lancia i test automatici |
| `npm run check` | Controlla i tipi del codice |
| `npm run aggiorna` | Legge FIP e PlayBasket e aggiorna `data/auto/` |
| `npm run foto` | Prepara le foto dei giocatori |
| `npm run migra` | Una tantum, già fatto: ricreava i dati dal vecchio progetto in `legacy/`. Si rifiuta di partire se `data/manuale/` esiste (con `-- --force` lo sovrascrive: non farlo) |

### Che cosa controlla `npm run valida`

**Errori** (bloccano tutto):

- un file che non rispetta il suo schema;
- un calendario sbagliato: 210 partite, 7 per giornata, ogni squadra 14 in casa e 14 fuori, andata e ritorno speculari;
- la classifica calcolata con le gare omologate diversa da quella ufficiale FIP;
- un riferimento a un giocatore, una squadra o una partita che non esiste;
- una foto senza permesso, o di un minorenne senza consenso dei genitori.

**Avvisi** (non bloccano, vanno letti):

- tabellini mancanti, parziali o con punti diversi dal risultato FIP;
- totali di carriera diversi dal riepilogo PlayBasket;
- schede di scouting da rivedere (scritte da più di 21 giorni, o con una media punti cambiata di oltre il 30%).

---

## Dove stanno i dati

| File | Cosa contiene | Chi lo scrive |
|---|---|---|
| `config/stagione.json` | Stagione, codici FIP e PlayBasket del girone, squadra di riferimento | a mano |
| `config/squadre.json` | Le 15 squadre: nomi, sigla, città, palestra, codici, colori | a mano |
| `config/sito.json` | Titolo, URL, email di contatto, indicizzazione, fonti attive | a mano |
| `auto/partite.json` | Le 210 partite con data, ora, campo, risultato e stato | pipeline |
| `auto/classifica_fip.json` | La classifica ufficiale FIP | pipeline |
| `auto/giocatori.json` | Nome, ruolo ed età dei giocatori (mai la data di nascita) | pipeline |
| `auto/rose.json` | Chi gioca in quale squadra, con numero di maglia | pipeline |
| `auto/tabellini.json` | Punti di ogni giocatore in ogni partita | pipeline |
| `auto/carriere.json` | Le stagioni di ogni giocatore | pipeline |
| `auto/meta.json` | Data dell'ultimo aggiornamento di ogni fonte | pipeline |
| `manuale/scouting.json` | Le schede di scouting | a mano / Claude Code |
| `manuale/note_squadre.json` | Note sulle squadre, stagione scorsa, mercato | a mano / Claude Code |
| `manuale/giocatori_extra.json` | Altezza e stato curato dei giocatori di Nerviano | a mano |
| `manuale/storia.json`, `manuale/guida.json` | La stagione 2025/26 e la guida al campionato | a mano |
| `manuale/correzioni.json` | Correzioni applicate sopra i dati automatici | a mano |
| `manuale/foto.json` | L'elenco delle foto con i permessi | a mano |

**Regola d'oro:** non modificare mai a mano i file in `data/auto/`. Al prossimo aggiornamento verrebbero sovrascritti.
Se un dato automatico è sbagliato, si corregge in `data/manuale/correzioni.json`.

Tutto ciò che si può calcolare (classifica provvisoria, medie, stato «Confermato» o «Nuovo arrivo», ex Nerviano,
sintesi automatica dei giocatori…) **non** è salvato: lo calcola il sito a ogni build.

---

## Le cose di tutti i giorni

### Aggiornare i dati

*La pipeline è provata dal PC. Dai server di GitHub PlayBasket risponde 403 (accesso negato): per questo l'aggiornamento automatico gira sul PC, vedi sotto. L'avvio da GitHub (Actions) resta disponibile ma, finché il blocco c'è, si ferma da solo.*

**Una volta sola, prima della GitHub Action:** nelle impostazioni del repository (Settings → Actions → General) attiva «Allow GitHub Actions to create and approve pull requests».

**Da GitHub (consigliato):**

1. Apri il repository su GitHub → scheda **Actions** → **Aggiorna dati** → **Run workflow**.
2. Lascia «completo» spento per l'aggiornamento normale (4-5 minuti). Accendilo a inizio stagione o se la classifica non torna (12-15 minuti).
3. Alla fine, nel riepilogo della workflow trovi il report: nuovi risultati, variazioni di classifica, marcatori della giornata, avvisi.
4. Se ci sono novità, GitHub apre una pull request «dati/aggiornamento». Vedi il punto successivo.

**Dal PC, in automatico ogni martedì (Windows):**

GitHub non può leggere PlayBasket (risponde 403 ai suoi server), ma dal PC di casa funziona. Lo script
`scripts/windows/aggiorna-settimanale.ps1` fa da solo tutto il giro e apre la pull request.
Lavora in una copia di lavoro separata (`%LOCALAPPDATA%\nerviano-basket\aggiornamento`): non tocca la cartella del progetto né i branch.

1. Una volta sola: `gh auth login` (GitHub CLI) e Git con le credenziali salvate.
2. Una volta sola, per pianificare il martedì alle 11:30:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\installa-attivita-martedi.ps1 -Unisci
   ```

   Opzioni: `-Ora 08:00` per cambiare orario, `-Unisci` (attivo dal 2026-12-08, deciso da Christian): la PR si unisce da sola se i controlli sono verdi
   e pubblica il sito; senza `-Unisci` il merge resta manuale, `-Rimuovi` per togliere l'attività.
3. Cosa fa ogni martedì: copia pulita di `origin/main` → `npm ci` → `npm run aggiorna` → `npm run valida` → `npm run build`
   → commit dei soli file di `data/auto/` → push → pull request con il report. Se non ci sono novità non apre niente.
   Se c'è già una PR di aggiornamento aperta non ne apre un'altra.
4. Se il PC era spento il martedì, parte appena viene riacceso (e c'è la rete). Serve l'utente collegato.
5. Com'è andata: `%LOCALAPPDATA%\nerviano-basket\log\ultimo-esito.txt` (e il log del giorno, nella stessa cartella).
   Se una fonte blocca (403, anti-bot) o i dati non sono validi, lo script non scrive né pubblica nulla e segna l'errore.

Prove a mano: `powershell -ExecutionPolicy Bypass -File scripts\windows\aggiorna-settimanale.ps1 -Prova` (legge i siti, non scrive nulla)
oppure senza `-Prova` per fare subito il giro vero. Per lanciare l'attività pianificata subito: `Start-ScheduledTask -TaskName NervianoBasket-AggiornaDati`.

**Dal PC, a mano:**

```powershell
git switch main
git pull
npm run aggiorna                 # aggiornamento normale
npm run aggiorna -- --prova      # fa tutto ma non scrive nulla: solo il report
npm run aggiorna -- --completo   # rilegge tutta la stagione
npm run aggiorna -- --solo fip   # una sola fonte (fip oppure playbasket)
```

Il report finisce anche in `.cache/report.md`. Poi crea un branch, fai commit e apri una pull request,
oppure chiedi a Claude Code: «aggiorna i dati».

La pipeline è educata: legge solo fip.it e playbasket.it, rispetta i loro robots.txt, si presenta con un nome onesto,
fa una richiesta alla volta con almeno un secondo e mezzo di pausa, e si ferma da sola se qualcosa non va.
Se i dati letti non sono validi **non scrive nulla**.

### Controllare e approvare una pull request

1. Apri la pull request su GitHub: nella descrizione c'è il report.
2. Vercel aggiunge un commento con il link all'**anteprima**: aprila e guarda home, classifica e una pagina giocatore.
3. Nella scheda **Files changed** devono esserci solo file di `data/auto/`.
4. Se il controllo verde ✅ è passato e l'anteprima è a posto, premi **Merge pull request**: dopo un minuto il sito è aggiornato.

### Modificare un testo o una scheda

I testi delle schede sono in `data/manuale/scouting.json`. Ogni scheda ha questa forma:

```json
{
  "giocatore": 14016,
  "tag": "Nuovo arrivo · Veterano",
  "profilo": "…",
  "percorso": "…",
  "lettura": "…",
  "da_guardare": "…",
  "autore": "Claude",
  "scritta_il": "2026-10-12",
  "dati_al": "2026-10-12"
}
```

- `giocatore` è il numero del giocatore su PlayBasket (si legge nell'indirizzo della sua pagina, `obj=…`).
- Se riscrivi tu la scheda, metti `"autore": "Christian"`: sparisce l'avviso «scritta con AI».
- Aggiorna `scritta_il` e `dati_al` con la data di oggi.

Dopo la modifica lancia `npm run valida` e `npm run dev` per vedere il risultato.

Si può anche chiedere a Claude Code, per esempio: «riscrivi la scheda di Maspero con i dati aggiornati».
Le schede vanno scritte in italiano, solo con fatti presi dai JSON, con un tono neutro per i minorenni.

Gli altri testi: note sulle squadre e mercato in `note_squadre.json`, stagione scorsa in `storia.json`,
zone, date e formula in `guida.json`. I testi fissi delle pagine sono nei file di `src/pages/`.

### Correggere un dato o nascondere un giocatore

In `data/manuale/correzioni.json`. Ogni voce ha un `motivo`, per ricordarsi perché c'è.

```json
{
  "partite": [
    { "partita": "000518", "nota": "Risultato a tavolino", "escludi_medie": true, "motivo": "…" }
  ],
  "giocatori": [
    { "giocatore": 123456, "nascosto": true, "motivo": "Richiesta di rimozione del 2026-11-02" }
  ],
  "carriere": [],
  "penalizzazioni": [
    { "squadra": "saronno", "punti": 1, "motivo": "Penalizzazione FIP comunicato n. …" }
  ],
  "eccezioni_controlli": [
    { "controllo": "tabellino", "chiave": "000518", "motivo": "…" }
  ]
}
```

- **`nascosto: true`** toglie il giocatore da **tutto** il sito alla build successiva: pagina personale, rose,
  tabellini, marcatori, ricerca e foto. È la risposta alle richieste di rimozione.
- **`penalizzazioni`** servono se la FIP toglie punti in classifica: senza, il controllo della classifica fallisce.
- **`eccezioni_controlli`** zittiscono un avviso già noto e accettato (`controllo` può essere `tabellino`, `classifica`, `carriera`, `punti_rosa`).

### Aggiungere una foto

Le foto **non** si scaricano da internet: le fornisci tu, solo con il permesso del club o del fotografo.
Per i minorenni serve il consenso dei genitori raccolto dalla società. Senza foto il sito mostra un riquadro con iniziali e numero.

1. Metti l'originale in `foto/da-elaborare/<id>.jpg` (la cartella non va su GitHub).
2. Aggiungi una voce in `data/manuale/foto.json`:

   ```json
   {
     "giocatore": 14016,
     "file": "14016.webp",
     "credito": "Foto: Mario Rossi",
     "fonte": "fornita da U.S. Nervianese PuntoeBasket",
     "permesso": "autorizzazione via email del 2026-10-20",
     "minorenne": false,
     "consenso_genitori": null,
     "aggiunta_il": "2026-10-20"
   }
   ```

3. Lancia `npm run foto`: ritaglia la foto in 4:5, la rimpicciolisce e **toglie tutti i metadati** (GPS compreso).
4. Lancia `npm run valida`, poi commit e pull request.

Per togliere una foto cancella la voce e il file `src/assets/giocatori/<id>.webp`, oppure metti `"nascosta": true`.
⚠️ La foto resta comunque nella storia di Git: per cancellarla del tutto bisogna riscrivere la storia del repository.

### Cambiare i colori

Tutti i colori e i caratteri sono in **`src/styles/tokens.css`**, con una parte per il tema chiaro e una per quello scuro.
I nomi parlano da soli: `--sfondo`, `--testo`, `--accento`, `--vittoria`, `--sconfitta`…

Dopo una modifica lancia `npm test`: un test controlla che ogni coppia testo/sfondo resti leggibile
(contrasto WCAG AA, anche per chi vede poco). Se un test fallisce, scurisci o schiarisci il colore indicato.

I colori delle squadre (usati nei badge e negli avatar) sono in `data/config/squadre.json`, campo `colori`.

---

## Se una fonte blocca la pipeline

Se FIP o PlayBasket rispondono «accesso negato» o mostrano una pagina di verifica anti-bot, la pipeline
**si ferma e lo dice**. Non prova ad aggirare il blocco: niente browser finti, proxy o trucchi. È una scelta voluta.

Cosa fare:

1. Se il blocco riguarda solo i server di GitHub, lancia `npm run aggiorna` dal tuo PC e fai push (oppure chiedi a Claude Code).
2. Se il blocco c'è anche dal PC, aspetta qualche giorno e riprova con calma.
3. Se continua, scrivi al sito in questione e chiedi il permesso.
4. Per escludere PlayBasket: in `data/config/sito.json` metti `"fonti": { "playbasket": false }`. La pipeline non lo contatta più
   e il sito toglie pagine dei giocatori, marcatori, rose, schede e ricerca. Restano calendario, classifica, risultati e guida.

---

## Cambio di stagione

1. **Archivia la stagione chiusa:** copia `data/auto/` e `data/manuale/` in `data/archivio/2026-27/`.
2. **Codici FIP:** su [fip.it/risultati](https://fip.it/risultati/) scegli il nuovo campionato e girone, poi copia dall'indirizzo
   i parametri `regione_codice`, `comitato_codice`, `codice_campionato`, `codice_fase` e `codice_girone` in `config/stagione.json`.
3. **Codici PlayBasket:** nel menu del campionato su playbasket.it, apri il calendario del girone e copia dall'indirizzo `season` e `lg`.
4. **Squadre:** aggiorna `config/squadre.json`. L'`obj` PlayBasket di una squadra si legge nell'indirizzo della sua pagina (`club.php?obj=…`).
   `npm run aggiorna -- --proponi-config` propone nomi FIP, maglie e varianti dei nomi PlayBasket in `.cache/squadre-proposta.json`.
5. Aggiorna `stagione` in `config/stagione.json`, svuota le schede in `manuale/scouting.json` e aggiorna guida e storia.
6. Lancia `npm run aggiorna -- --completo`, poi `npm run valida` e `npm run build`.

---

## Prima di rendere pubblico il sito

- [ ] **Chiedere il permesso a PlayBasket** per usare i loro dati (lo chiedono per email: info@playbasket.it).
- [x] `url` ed `email` veri in `data/config/sito.json` (fatto).
- [ ] Valutare di rendere **privato** il repository: oggi è pubblico e chiunque può scaricare i JSON con rose e carriere, anche di minorenni.
- [ ] Rileggere le note legali (`src/pages/note-legali.astro`).
- [ ] Decidere se il sito deve comparire su Google: `"indicizzabile": true` in `sito.json` toglie il `noindex` e pubblica la sitemap.
- [ ] Controllare che le foto pubblicate abbiano tutte permesso e, per i minorenni, consenso dei genitori.

---

## Domande frequenti

**Perché la classifica è diversa da quella FIP?**
Sul sito ci sono due classifiche: quella **ufficiale FIP**, che conta solo le gare omologate, e quella **provvisoria**,
che comprende anche i risultati non ancora omologati. La provvisoria compare solo quando serve, con un avviso.

**Perché un giocatore ha 0 partite ma ha giocato?**
I punti arrivano dai tabellini di PlayBasket, che le società caricano qualche giorno dopo la partita (a volte mai).

**Perché le date «tra 3 giorni» sono giuste anche se non aggiorno?**
Le calcola il browser con la data di oggi. Senza JavaScript si vede la data della prossima partita al momento dell'ultimo aggiornamento.

**Il sito usa cookie o statistiche?**
No. Nessun cookie, nessuna statistica di visita, nessuna richiesta a siti esterni.

**Chi scrive le schede di scouting?**
Claude, a partire dai soli dati PlayBasket, senza aver visto le partite: ogni scheda lo dice. Si possono riscrivere a mano.
