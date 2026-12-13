# Estratto scadenze in PDF ed Excel — design

Data: 2026-12-13

## Perché

Dalla sezione Scadenze l'utente vuole un estratto da stampare (PDF) o da esportare (Excel), scegliendo quali
tipologie includere (anche più di una), con l'immagine/miniatura dell'allegato di ogni scadenza e, per le
scadenze collegate a fatture di Fatture in Cloud, le fatture con il loro stato di pagamento.

## Obiettivi

1. Pulsante **«Estratto»** nella vista Scadenze di un blocco (`ScadenzeView`), che apre una finestra con i filtri:
   - **Periodo** dal/al (proposto: l'anno del blocco aperto); le date sono incluse.
   - **Tipologie**: Finanziamento, Assegno / Bonifico, Utenza, Tassa, Altro — caselle, almeno una (proposte tutte).
   - **Stato**: tutte / da pagare / pagate.
   - **Includi annullate** (spento) e **Includi da programmare** (spento: le scadenze senza data, fuori periodo).
   - Due pulsanti: **Stampa PDF** e **Esporta Excel**.
2. **PDF** = pagina di stampa A4 **orizzontale** nel gruppo `(print)`, stesso stile della scheda singola
   (logo e dati azienda in testa), che si salva con «Stampa → Salva come PDF». Si apre in una nuova scheda.
   Una riga per scadenza: data, fornitore e descrizione (con «rata n di N» se c'è), tipologia, conto, importo,
   stato (pagata / da pagare / annullata), fatture collegate, miniatura dell'allegato.
   In testa i filtri usati; in fondo totali per tipologia e totale generale (pagato, da pagare, totale).
3. **Excel** (`.xlsx`) generato sul server con `exceljs`: stesse colonne, la miniatura dell'allegato **dentro la
   riga** (immagine ridotta), le fatture collegate in una cella su più righe; foglio con intestazione, filtri
   usati e totali in fondo. Importi come numeri (formato euro), date come date.
4. **Fatture collegate** (tabella `scadenze_fatture` → `fatture_fornitori` + rate): per ognuna tipo (fattura /
   nota di credito), numero, data, quota coperta da questa scadenza e **stato di pagamento della fattura**
   (pagata / parziale / da pagare / scaduta, `statoPagamento` di `lib/fic/stato-pagamento.ts`).
5. Le scadenze sono prese da **tutti i blocchi** in base alla data, ordinate per data (poi fornitore).

## Non obiettivi

- Nuove tipologie (assegni e bonifici restano una tipologia, «Assegno / Bonifico»).
- Allegare i file originali (PDF completi) all'estratto: solo l'immagine/miniatura.
- Invio per email dell'estratto, salvataggio di filtri preferiti.

## Anti-obiettivi

- Un elenco tagliato in silenzio (PostgREST tronca a 1000 righe): letture con `selectAll`.
- Totali che contano le annullate quando non sono incluse, o che le contano come da pagare quando lo sono
  (un'annullata si mostra ma resta fuori dai totali, come nel resto dell'app).
- Dati di un'altra organizzazione: ogni lettura filtra `organization_id`, accesso `requireAccesso('commesse')`.

## Vincoli

- Allegati nel bucket delle scadenze: per i PDF si usa `anteprima_path` (immagine della prima pagina), per le
  immagini `foto_path`; URL firmati a tempo per la pagina di stampa; per l'Excel il server scarica l'immagine e la
  riduce con `sharp` (già nel progetto). Un allegato che non si legge non ferma l'estratto: cella vuota.
- Logica pura (filtri, ordinamento, totali, righe delle fatture) in `lib/` con test Vitest; lint a zero.
- Nome cliente/fornitore come scritto; testi in italiano; pulsanti `h-11`.

## Approcci

1. **Pagina di stampa A4 orizzontale + Excel con miniature via `exceljs`** (scelto): stesso stile della scheda
   singola, poco codice per il PDF; libreria nuova solo per l'Excel con immagini.
2. PDF come file con `@react-pdf/renderer`: file diretto, ma impaginazione da rifare e file pesanti con molte
   immagini.
3. Come 1 ma Excel senza immagini (libreria `xlsx` già presente): l'allegato diventa un link che scade.

## Il come, già deciso

- Filtri in URL: `/scadenze/estratto?dal=YYYY-MM-DD&al=YYYY-MM-DD&cat=assegno,finanziamento&stato=tutte&annullate=0&daprogrammare=0`;
  la stessa stringa per la route Excel `GET /api/scadenze/estratto` (risponde con l'allegato `.xlsx`).
- Una sola funzione server `getEstrattoScadenze(filtri)` (in `actions/scadenze.ts` o file dedicato) che legge
  scadenze, conti, blocchi, collegamenti e fatture con rate, e restituisce righe già pronte; la usano sia la
  pagina di stampa sia la route Excel.
- Funzioni pure in `lib/estratto-scadenze.ts`: lettura/validazione dei filtri dall'URL, filtro, ordinamento,
  totali per tipologia, testo delle fatture collegate.

## Scelte mie (da controllare)

- Le scadenze pagate con data fuori periodo restano fuori (il periodo è sulla data di scadenza, non sulla data di
  pagamento, che l'app non registra).
- La miniatura nel PDF è alta circa 2,5 cm; cliccando nella pagina a schermo si apre l'allegato intero.
- Nome file Excel: `Estratto scadenze dal 01.01.26 al 31.12.26.xlsx`.

## Lasciato a chi costruisce

- Larghezze delle colonne, interruzioni di pagina (righe mai spezzate a metà), intestazione ripetuta a ogni pagina.
- Dimensione esatta delle miniature nell'Excel.
