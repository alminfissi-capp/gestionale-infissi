# Lettore prezzi ESP sui PC dell'ufficio — design

Data: 2026-12-13. Approvato in chat dall'utente («sì va bene», PC sempre acceso + questo PC, cartella da installare domani).

## Perché
Dal 21/11/2026 crm.edilsiderspa.it non risponde ai server di Vercel (timeout sia da Washington `iad1` sia da Francoforte `fra1`, verificato il 13/12),
mentre dai PC dell'ufficio risponde in ~1 s. Il servizio `esp-backend` su Vercel quindi non legge più prezzi: Magazzino, aggiornamento a gruppi
e Archivio inox restano col prezzo vecchio. La lettura deve partire da una rete d'ufficio.

## Obiettivi
- I prezzi ESP tornano ad aggiornarsi dai tre punti di oggi (prezzo singolo Magazzino, coda a gruppi `/api/sync-prezzi`, prezzi Archivio inox), con gli stessi dati di oggi.
- Il lettore gira su due PC Windows 11: quello sempre acceso (principale) e questo (riserva). Basta che uno sia acceso.
- Installazione sull'altro PC senza prerequisiti: una cartella con «Installa» (doppio clic), via AnyDesk.

## Non obiettivi
- Nessun cambio alle regole di lettura (ricerca, preventivo di prova, totale): il codice di `ESP-Backend/scraper.js` si porta così com'è.
- Spegnere `esp-backend` su Vercel: si fa dopo, quando il lettore funziona (scelta dell'utente).

## Anti-obiettivi
- Il PC non deve diventare raggiungibile da internet (niente tunnel, niente porte aperte).
- La cartella da copiare non contiene la chiave di servizio di Supabase.
- Due PC non devono litigare sulla stessa sessione Edilsider (login doppio che butta fuori l'altro).

## Approcci considerati
1. **Coda nel database (scelto dall'utente).** WinStudio scrive la richiesta, un PC la prende, legge Edilsider, scrive il risultato; WinStudio aspetta la riga. Solo connessioni in uscita. Costo: si adattano i tre punti di chiamata.
2. Tunnel verso il PC (Cloudflare): WinStudio invariato, ma PC esposto, account e dominio in più. Scartato.

## Disegno
**Database** (migrazione nuova):
- `esp_lettori`: un PC per riga — `nome`, `priorita` (1 principale, 2 riserva), `token_hash` (sha256), `ultimo_segnale_at`, `versione`, `n_ordine` (preventivo di prova ESP in uso). RLS: lettura per l'organizzazione, scrittura solo dal server.
- `esp_richieste`: `codice`, `reparto`, `stato` (`in_attesa`/`in_corso`/`completata`/`non_trovato`/`errore`), `risultato` jsonb (stesso JSON di `/api/item` di oggi), `errore`, `lettore_id`, tempi. RLS come sopra; scrive il server di WinStudio col client di servizio filtrando l'organizzazione.
- Il PC parla solo con tre funzioni SECURITY DEFINER chiamabili con la chiave pubblica (anon) + il suo token: `esp_lettore_segnale(token, versione, n_ordine)`, `esp_lettore_prendi(token)` (presa atomica), `esp_lettore_chiudi(token, id, stato, risultato, errore)`. Token sbagliato = niente.
- **Priorità:** la riserva prende una richiesta solo se nessun lettore di priorità migliore ha dato segnale negli ultimi 90 s. Così di solito Edilsider vede una sola sessione.
- Richieste chiuse più vecchie di 7 giorni cancellate dalla `prendi`; richieste `in_corso` da più di 3 minuti tornano `errore` (PC caduto a metà).

**WinStudio** — `chiediPrezzoEsp(codice, reparto)` lato server:
- se nessun lettore ha dato segnale negli ultimi 2 minuti → esito `spento` subito, senza attendere;
- altrimenti inserisce la richiesta e la rilegge ogni secondo fino a 90 s → `{ esito: 'ok', json } | 'non_trovato' | 'errore' | 'spento' | 'scaduta' }`.
- `getPrezzoLive` e `/api/sync-prezzi` la usano al posto del `fetch` a `ESP_BACKEND_URL`; il resto (cache 12 h, upsert `catalogo_prezzi`, aggiornamento `catalogo_articoli`, «resta il prezzo di prima») non cambia. `warmupESPBackend` diventa inutile e si toglie.
- Il badge del preventivo di prova in Magazzino legge `n_ordine` del lettore attivo invece di `crm_sessions`.
- Impostazioni → Collegamenti: riquadro «Lettore prezzi ESP» con i PC, priorità e ultimo segnale (attivo / spento da …), per verificare l'installazione.

**Programma sul PC** — cartella `lettore-esp/` nel repository:
- Node con i tipi tolti al volo (come il ponte), `playwright-core` con il browser **Edge** di Windows (`channel: 'msedge'`, nascosto). Browser sempre aperto: niente avvio a freddo.
- Ciclo: segnale ogni 30 s; chiede una richiesta ogni 1,5 s; una alla volta.
- Sessione Edilsider e preventivo di prova tenuti dal PC (`n_ordine` salvato in un file locale per riusarlo dopo un riavvio); non usa più `crm_sessions`.
- Log giornaliero 30 giorni, avvio nascosto all'accensione con riavvio se si ferma (come il ponte, in `C:\LettoreESP`).

**Cartella da copiare** — preparata da uno script nel repository, una per PC (`principale`, `riserva`):
- `node.exe` (copia di quello di questo PC, v24), `node_modules`, codice, `config.json` con indirizzo Supabase, chiave pubblica, token del PC, priorità.
- `Installa.cmd`: copia in `C:\LettoreESP`, chiede utente e password Edilsider in una finestra, li scrive in `.env` leggibile solo dall'utente, avvio automatico, parte subito. `Disinstalla.cmd` per togliere tutto.

## Lasciato a chi costruisce
Nomi interni, forma esatta delle funzioni SQL, testo dei messaggi a schermo coerente con quelli esistenti.
