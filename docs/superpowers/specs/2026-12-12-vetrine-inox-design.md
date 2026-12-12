# Vetrine inox in "Rilievi e progettazione" — design

Data: 2026-12-12 · Origine: pacchetto `serramenti-inox-v3.zip` (Dropbox, `WIN STUDIO SOFTWARE/ESTENSIONI`)

## Perché

L'utente fa vetrine e porte in tubolare d'acciaio inox e ha già un programma (HTML + JS, senza build) che disegna
la forma, sceglie i tubi delle sezioni, ottimizza i tagli su barre da 6 m e calcola il costo. Oggi vive da solo, salva
nel browser e fa un suo preventivo. Lo scopo è che **una vetrina inox diventi una voce del preventivo WinStudio,
insieme agli altri infissi**, con lo stesso percorso dei rilievi FP: anteprima costi e ricarichi, poi
"Trasferisci in Preventivi" su un preventivo nuovo o esistente.

## Obiettivi

1. La sezione "Rilievo misure" si chiama **"Rilievi e progettazione"**: menu laterale, titolo di `/rilievo`,
   titoli delle pagine (`metadata`), Impostazioni.
2. Nuova voce **"Vetrine inox"** nel menu di `/rilievo`: elenco progetti, ognuno con un cliente e una o più vetrine.
3. Editor della vetrina in **4 passi con lo stile di WinStudio** (shadcn/Tailwind), stessi contenuti del programma
   originale: 1 Forma · 2 Tubi · 3 Vetri e accessori · 4 Costi.
4. **Costi come nei rilievi FP**: materiali dal motore inox + manodopera da **minuti per fase scritti a mano**
   (taglio, lavorazione, montaggio, assemblaggio, posa) × costi orari del profilo di calcolo FP, poi spese generali,
   utile, provvigione, imballo, viaggio, materiali vari, altro con la formula `prezzoComeFp`. Stessa tabella
   (`RiepilogoCosti` o un suo equivalente) e percentuali modificabili per progetto.
5. **Trasferisci in Preventivi** con la stessa finestra (`DialogTrasferimento`): nuovo o esistente, domanda
   sostituisci/aggiungi se il preventivo contiene già le vetrine di quel progetto. Ogni vetrina = una riga `libera`.
6. **Listino inox** in Rilievi → Database e impostazioni: tubi (€/kg satinato e grezzo, €/m forzati da offerta),
   vetri (€/m² per tipo), guarnizione €/m, accessori (codice, descrizione, prezzo, moltiplicatore v/a/p/d/f).
7. Dal progetto si scaricano la **scheda officina** e la **distinta di taglio** (CSV), come nel programma originale.

## Non obiettivi

- Niente lavoro offline (a differenza del rilievo in cantiere): l'editor salva sul server.
- Il passo "Preventivo" del programma originale (ricarico unico, sconto, IVA, preventivo HTML scaricabile) **sparisce**:
  il preventivo è quello di WinStudio.
- Il calcolo automatico della manodopera del motore (giunti × 20 min, ecc.) **non entra nel prezzo**.
- Nessuna esportazione verso FP PRO per le righe inox.

## Anti-obiettivi (sarebbe un fallimento anche se funziona)

- Cambiare i numeri del motore: geometria, distinta, ottimizzazione barre, vetri e accessori devono dare **gli stessi
  valori** del programma originale (i test del pacchetto sono stati verificati a mano dall'utente; se cambiano si chiede).
- Un'interfaccia più complicata dell'originale: l'utente l'ha voluta con pulsanti grandi, parole da officina e opzioni
  avanzate chiuse ("Misure precise" e simili in sezioni a scomparsa). Va mantenuto.
- Utile gonfiato nel Report interno, nella contabilità di commessa e nelle statistiche perché spese generali e
  provvigione delle righe inox finiscono nell'utile (vedi Vincoli).
- Toccare il rilievo in cantiere FP o le righe `config_fppro` esistenti.

## Vincoli

- Motore: copiare `engine/catalog.js` e `engine/core.js` **senza cambiare la logica** in `lib/inox/` (puro, senza
  Supabase, come il resto di `lib/`). Ammesso: renderli importabili da TypeScript (ESM + tipi in un `.d.ts` o
  traduzione meccanica in TS) e aggiungere funzioni nuove. Le regole del pacchetto restano: tutto il calcolo nel motore,
  progetti esterni sempre da `migrate()`, valori utente nei template SVG/HTML sempre con `esc()`.
- Test: portare `tests/engine.test.js` in Vitest (già usato nel progetto) con gli stessi valori attesi.
- Multi-tenancy: tabelle nuove con `organization_id`, RLS con `get_user_organization_id()`, permesso modulo `rilievo`
  (scrittura per salvare), `preventivi` scrittura per il trasferimento — come `trasferisciInPreventivi`.
- Migrazioni con la Supabase CLI (`db query --linked -f`), non `db push` (vedi memoria del progetto).
- Elenchi mai tagliati: l'elenco progetti usa `Paginazione` da 60 se cresce.
- Ogni sottopagina ha `PulsanteIndietro`.
- Cliente sempre "Nome Cognome"; ricerca clienti solo via `lib/ricerca-clienti.ts`.
- React Compiler: niente letture di `ref.current` in render; misure DOM in `useState`.
- **Costi nel preventivo**: `lib/preventivo-costi.ts` (`speseFp`) toglie dall'utile spese generali, provvigione e
  spese varie leggendo `config_fppro.calcolo.prezzo`. Le righe inox devono essere lette allo stesso modo da:
  `lib/preventivo-costi.ts`, `actions/contabilita-commessa.ts`, `app/(dashboard)/commesse/statistiche/page.tsx`
  (select con `prezzo_fp:config_fppro->calcolo->prezzo`), e il calcolo interno va tolto nella pagina pubblica
  (`lib/preventivo-pubblico.ts`).

## Approcci considerati

- **A. Programma originale in iframe/pagina dentro WinStudio** — rapido, nulla di perso, ma aspetto diverso dal resto.
- **B. Interfaccia rifatta in React con lo stile WinStudio, motore riusato com'è** — **scelto dall'utente**:
  tutto uniforme; più lavoro e rischio di perdere dettagli d'uso (mitigato: stessi passi, stesse interazioni).

Ricarichi: **come nei rilievi FP** (scelto) invece del ricarico unico del programma originale, così vetrine inox e
infissi nello stesso preventivo seguono la stessa logica. Manodopera: **minuti per fase scritti a mano** (scelto).

## Cosa ha deciso l'utente

- Interfaccia B; ricarichi e formula dei rilievi FP; minuti per fase a mano, stesse cinque fasi FP.
- La vetrina diventa una voce del preventivo WinStudio, trasferita su preventivo nuovo o esistente.
- Rinomina della sezione in "Rilievi e progettazione".
- Ha approvato il riepilogo che conteneva anche le scelte di Claude segnate sotto.

## Disegno

### Dati

- `inox_progetti`: `id`, `organization_id`, `nome`, `cliente_snapshot jsonb` (stesso formato di
  `ClienteSnapshotRilievo`, con `clienteId` se dall'anagrafica), `config_prev_fp_id int` (profilo di calcolo FP scelto),
  `percentuali jsonb` (correzioni come `percentuali_fp` dei rilievi), `listino jsonb` (copia del listino inox alla
  creazione), `created_at`, `updated_at`.
- `inox_vetrine`: `id`, `organization_id`, `progetto_id` (cascade), `ordine`, `posizione` (testo), `quantita`,
  `progetto jsonb` (il progetto del motore, schema `inox-serramento/2`), `minuti jsonb`
  (`{taglio, lavorazione, montaggio, assemblaggio, posa}`), `created_at`, `updated_at`.
- Listino inox per organizzazione: tabella `inox_listino` (una riga per organizzazione, `dati jsonb` con `prices`,
  `glass` €/m² per tipo, `gasket`, `acc[]`) — *scelta di Claude*. Valori iniziali = quelli di `defaultProject()`.
- Righe del preventivo: nuova colonna `articoli_preventivo.config_inox jsonb` =
  `{ progettoId, vetrinaId, progetto, minuti, calcolo: { prezzo, materiali, ... } }` — *scelta di Claude*, per non
  confondere le righe inox con quelle FP (che un giorno vanno esportate in FP PRO). I lettori dei costi elencati nei
  Vincoli leggono il prezzo da `config_fppro` **o** `config_inox`.

### Listino nel progetto

Alla creazione del progetto si copia il listino inox corrente in `inox_progetti.listino`; ogni vetrina nuova prende
da lì `prices`, prezzi vetri e accessori dentro il suo `progetto` (il motore li vuole nel progetto). Un pulsante
"Aggiorna prezzi dal listino" sul progetto ricopia il listino corrente — *scelta di Claude*. I preventivi già fatti
non cambiano.

### Calcolo di una vetrina (`lib/inox/costi.ts`, puro, con test)

1. `C = InoxEngine.calc(progetto)` → materiali = `C.mat` (profili + vetri + guarnizione + accessori).
2. Ore = minuti/60 per fase; `prezzoComeFp(C.mat, ore, profilo, extra=0)` dove profilo = `fp_config_prev` scelto +
   `percentuali` del progetto (stessa precedenza di `calcolaRilievoFp`).
3. Il motore continua a calcolare `C.lab/hours` ma il risultato si mostra solo come aiuto (pezzi da tagliare, giunti,
   metri di cordone) accanto ai campi minuti. `C.cost/sell/net/iva` del motore non si usano.
4. Avvisi del motore (`C.warn`): mostrati nel passo 4; il trasferimento è bloccato se ci sono interferenze o pezzi più
   lunghi della barra? — **lasciato al builder: mostrare e non bloccare**, salvo che l'utente dica diversamente.

### Pagine

- `/rilievo` (MenuRilievo): titolo "Rilievi e progettazione"; voci: Rilievo in cantiere, **Vetrine inox**, Database e impostazioni.
- `/rilievo/inox`: elenco progetti (nome, cliente, n. vetrine, totale imponibile, data), "Nuovo progetto".
- `/rilievo/inox/[id]`: testata progetto (nome, cliente con la stessa scelta del rilievo — `ClienteRilievo` se riusabile),
  profilo di calcolo, elenco vetrine con miniatura (`svg.front` mini), quantità, imponibile; riepilogo costi del
  progetto (somma delle vetrine × quantità); pulsanti "Trasferisci in Preventivi", "Scheda officina", "Distinta di taglio".
- `/rilievo/inox/[id]/vetrina/[vid]`: editor 4 passi. Passi come tab/bottoni grandi in alto, Indietro/Avanti in basso,
  Annulla/Ripeti (cronologia come nell'originale). Salvataggio automatico con ritardo (debounce) e stato "salvato".
  - **1 Forma**: schemi pronti (`PRESETS` con miniature), L×H, disegno frontale interattivo (`svg.front(p,{edit:1,sel})`)
    con trascinamento di montanti/traversi/divisione ante (`ops.*`), pannello del campo scelto (fisso / anta / 2 ante,
    cerniere, soglia, dividi/togli), "Misure precise" a scomparsa.
  - **2 Tubi**: sezioni usate (`usedNodes`), disegno della sezione (`svg.node`) con tubi trascinabili, scelta tubo
    (catalogo quadri/rettangolari), finitura, ruolo, taglio 45/90, rotazione; contatti/interferenze come l'originale.
  - **3 Vetri e accessori**: vetro anta e vetro fisso (tipo, spessore, €/m²), accessori presi dal listino del progetto
    (quantità, moltiplicatore), aggiunta/rimozione.
  - **4 Costi**: minuti per fase con l'aiuto del motore accanto, barre ottimizzate per profilo, distinta, vetri,
    tabella costi come nei rilievi, avvisi.
- Rilievi → Database e impostazioni: nuova scheda **Listino inox**.

Il disegno SVG resta generato dal motore (stringhe) e inserito nel DOM; le interazioni si agganciano agli attributi
`data-*` che il motore già mette (`data-mul`, `data-tra`, `data-split`, `data-cell`, sezioni) — *scelta di Claude*,
così il disegno resta identico all'originale. Come esattamente portare il codice di `ui/app.js` in componenti React
è lasciato al builder.

### Trasferimento

Server action `trasferisciInoxInPreventivi(progettoId, destinazione?)` modellata su `trasferisciInPreventivi`:
ricalcola **sul server** ogni vetrina (motore + profilo + minuti; mai fidarsi del prezzo dal browser), per ognuna crea
una riga `libera`:
- `tipologia`: «Vetrina inox {descrizione schema} {L}x{H}» (es. "Vetrina inox 2 ante 1880x2550");
- `note`: posizione, vetri (anta/fisso), finitura tubolare (satinato/grezzo), accessori principali — una riga per voce;
- `immagine_url`: `svg.front(p,{print:1})` → PNG con `sharp` in `preventivi-allegati` (come `disegnoPng`); se fallisce la riga si crea lo stesso;
- `prezzo_unitario` = imponibile arrotondato al centesimo; `costo_acquisto_unitario` = materiali; `costo_posa` = costo lavoro;
- `config_inox` come sopra.
Preventivo nuovo: cliente come nel trasferimento dei rilievi. Esistente: `aggiungiRigheRilievoAPreventivo` va
generalizzato per sostituire le righe di un progetto inox (`config_inox->>progettoId`).
`DialogTrasferimento` riceve l'elenco dei preventivi che contengono già il progetto.

### Documenti officina

"Scheda officina": `E.html.sheet(p)` di ogni vetrina in una pagina stampabile (rotta del gruppo `(print)` o finestra
di stampa). "Distinta di taglio": `E.csv.cutList(p)` scaricato (un file per vetrina o uno unico con colonna vetrina —
lasciato al builder).

## Altre scelte di Claude (dalla rilettura da builder)

- Profilo di calcolo del progetto: preselezionato come nei rilievi (`ALM2026`, altrimenti il primo); se cambia, i
  costi si ricalcolano.
- Impostazioni di taglio del motore (`cut`: barra 6000, lama, intestatura, sfrido minimo, barre intere sì/no)
  restano nel progetto della vetrina e si cambiano nel passo 4 in una sezione a scomparsa "Taglio barre"; i valori
  iniziali vengono dal listino inox.
- `name`/`cliente`/`ditta` del progetto motore si riempiono dal progetto WinStudio prima di generare scheda officina e
  disegni (non si chiedono due volte).
- Descrizione dello schema per la riga del preventivo derivata da `layout()` (numero ante e fissi), es. "fisso + porta
  1 anta + fisso".
- Modifica del Listino inox: permesso `rilievo` in scrittura.
- Avvisi del motore: mostrati, non bloccano il trasferimento.

## Lasciato al builder

- Come tradurre `ui/app.js` in componenti (suddivisione, hook, gestione puntatore), purché le interazioni restino.
- Se mantenere il motore in JS con tipi `.d.ts` o tradurlo in TS (senza cambiare logica, test verdi).
- Dettagli grafici dentro lo stile shadcn esistente; il disegno SVG resta quello del motore.
- Formato della distinta multi-vetrina.
