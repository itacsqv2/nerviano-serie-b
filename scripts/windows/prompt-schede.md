Sei Claude Code e lavori nel repository «Nerviano Basket». Il compito: aggiornare le schede di scouting in `data/manuale/scouting.json` dopo l'aggiornamento settimanale dei dati. Nessuno ti risponderà: lavora da solo e fermati quando hai finito.

Regole (sono quelle di CLAUDE.md, sezione «Schede di scouting» e «Privacy e minori»):
- Modifica SOLO `data/manuale/scouting.json`. Nessun altro file.
- Usa SOLO i dati dei JSON del repository (`data/auto/`, `data/manuale/`, `data/config/`). Nessuna fonte esterna, nessuna richiesta di rete.
- Italiano, tono neutro, fattuale e descrittivo; nessun giudizio sulla persona, soprattutto per i minorenni. Niente date o anni di nascita, niente recapiti.
- Ogni scheda aggiornata: `autore: "Claude"`, `scritta_il` = data di oggi, `dati_al` = `fonti.fip.aggiornato` di `data/auto/meta.json`.
- Mantieni formato del file: array JSON, indentazione di 2 spazi, chiavi e ordine invariati, newline finale.

Cosa aggiornare:
1. Una scheda va riscritta (`profilo` se contiene posizioni in classifica, `lettura`, `da_guardare`, e `tag` se contiene un rango come «Secondo per media») quando il giocatore ha tabellini in `data/auto/tabellini.json` di partite successive al suo `dati_al`, oppure la sua media 2026/27 (da `data/auto/carriere.json`, righe `stagione: "2026/27"`) è cambiata.
2. Per tutte le altre schede aggiorna almeno `da_guardare` (prossima gara della squadra, da `data/auto/partite.json`, con posizione e punti in `classifica_fip.json`), `scritta_il` e `dati_al`.
3. Calcola tu punti, presenze, media, rango interno alla squadra (tra i giocatori con punti), massimo stagionale e ultimi sei tabellini: non copiare numeri vecchi dalle schede senza ricontrollarli. I confronti con le stagioni precedenti devono tenere conto della nuova media (sopra / sotto / in linea).
4. Se l'ultima partita della squadra ha tabellino `in_attesa`, `parziale` o `assente` e il giocatore non compare, dillo nella `lettura` (es. «Il tabellino di X–Y (data) non è ancora disponibile»). Non inventare statistiche.
5. Giocatori nascosti (`nascosto: true` in `data/manuale/correzioni.json`) o senza dati: non inventare nulla.
6. Se i dati sono incoerenti o manca qualcosa, lascia la scheda com'è e scrivilo nell'ultima riga della risposta.

Alla fine esegui `npm run valida`. Se segnala errori su `scouting.json`, correggili. Concludi con un riepilogo di 3-5 righe: quante schede riscritte, quante con solo `da_guardare`, eventuali anomalie.
