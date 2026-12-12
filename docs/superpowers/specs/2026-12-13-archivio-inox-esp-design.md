# Archivio articoli inox collegato a ESP — design

Data: 2026-12-13 · Segue: `2026-12-12-vetrine-inox-design.md`, `2026-12-12-editor-inox-due-fasi-design.md`

## Perché

Oggi i prezzi delle vetrine inox stanno in un "Listino inox" scritto a mano: €/kg per finitura, €/m forzati,
vetri a €/m², accessori. Profili e accessori sono però tutti nel catalogo ESP di Edilsider, che WinStudio legge già
in Magazzino con i prezzi aggiornati. L'utente vuole **un archivio vero** (profili, accessori, vetri, ognuno con
codice, descrizione, disegno e costo) e, per profili e accessori, **il costo preso da ESP** collegando il codice,
così il preventivo parte da prezzi veri senza riscriverli.

## Obiettivi

1. **Archivio inox** in Impostazioni → Rilievi e progettazione, **al posto della scheda "Listino inox"**, con tre
   schede: **Profili**, **Accessori**, **Vetri**. In fondo a Vetri la **guarnizione** a costo indicativo €/m.
2. **Profili**: una riga per tubo (misura del motore, es. `40x40x2`) e finitura (satinato/grezzo), con codice ESP,
   descrizione, foto/disegno da ESP, prezzo ESP, €/m e data dell'ultimo prezzo.
   - Costo al metro = prezzo ESP della barra ÷ lunghezza della barra (dalla descrizione «LUNGHEZZA 6000MM»,
     altrimenti 6 m). Se l'unità ESP è già al metro (`ML`) il prezzo è già €/m.
   - **Proposta automatica dei codici**: dai tubolari inox del catalogo (reparto 5) si leggono forma, misure,
     spessore e finitura dalla descrizione e si propone il codice per ogni tubo del motore. La proposta resta
     **"da confermare"** finché l'utente non la conferma; una proposta non confermata non dà il prezzo.
   - Tubi senza codice confermato: costo come oggi, peso × €/kg della finitura (i due €/kg restano in fondo alla
     scheda Profili).
3. **Accessori**: codice, descrizione, foto, prezzo al pezzo, quantità e "per" di partenza (come oggi). Si
   aggiungono **cercando nel catalogo ESP** per codice o descrizione (tutti i reparti) oppure come riga a mano senza
   codice (prezzo scritto). Sono quelli proposti in Fase 1 dell'editor.
4. **Vetri**: nome (tipo), spessore, €/m², codice facoltativo; scritti a mano (su ESP non ci sono). Sono i tipi
   scelti in Fase 1 dell'editor, al posto dell'elenco fisso del motore.
5. **Aggiorna prezzi da ESP**: un pulsante rilegge il prezzo di tutti gli articoli con codice confermato, con
   avanzamento a schermo; si può lasciare la pagina aperta e continuare. Un prezzo letto da meno di 12 ore non si
   rilegge (regola del servizio esistente). Se ESP non risponde resta il prezzo precedente con la sua data e la
   riga è segnata «non aggiornato». Anche il singolo articolo si può aggiornare dalla sua riga.
6. **I progetti non cambiano da soli** (scelta dell'utente): un progetto nuovo copia i prezzi dell'archivio;
   «Aggiorna prezzi dal listino» diventa **«Aggiorna prezzi dall'archivio»** e ricopia i prezzi attuali. Le vetrine
   già calcolate e i preventivi già fatti restano come sono.

## Non obiettivi

- Prezzi che si aggiornano da soli nei progetti o in background senza che l'utente lo chieda.
- Tubi tondi e finitura lucida (il motore non li disegna): non si propongono.
- Vetri da ESP; nuove misure di tubo che il motore non conosce (il motore ne ha già 229).
- Modifiche al motore (`lib/inox/motore/*`), al calcolo del prezzo della vetrina, al trasferimento.
- Scrivere su ESP o sul catalogo del Magazzino (solo lettura, a parte la cache prezzi che il servizio già scrive).

## Anti-obiettivi

- Un prezzo ESP sbagliato preso in silenzio: un codice proposto ma non confermato non deve entrare nei prezzi.
- Un errore di ESP che azzera un prezzo: si tiene sempre l'ultimo buono, con la data.
- Una vetrina già nel preventivo che cambia prezzo perché si è aggiornato l'archivio.

## Vincoli

- Multi-tenant: tabella nuova con `organization_id DEFAULT get_user_organization_id()` e policy `org_access`,
  come le altre `inox_*`.
- Lettura prezzi **solo** tramite il servizio esistente `getPrezzoLive(codice, reparto)` di `actions/magazzino.ts`
  (backend ESP, fino a 90 s ad articolo, cache 12 h in `catalogo_prezzi`).
- Elenchi mai tagliati (paginazione o tutto), lint a zero, logica pura in `lib/inox/` con test Vitest.
- Il prezzo ESP si usa così com'è come costo (ipotesi confermata: è il prezzo dell'account, già scontato).
- La migrazione si applica con `supabase db query --linked -f` (mai `db push`).

## Approcci

1. **Archivio proprio appoggiato al catalogo ESP del Magazzino** (scelto): tabella `inox_articoli`, ogni riga può
   puntare a un codice di `catalogo_articoli`; prezzi letti con il servizio esistente e salvati nella riga con data.
2. Catalogo del Magazzino usato come archivio: niente posto per vetri, righe senza codice e legame tubo↔codice.
3. Import di un listino ESP da file: niente servizio lento ma niente collegamento vero.

## Il come, già deciso

- **Tabella `inox_articoli`**: `id`, `organization_id`, `tipo` (`profilo`|`accessorio`|`vetro`), `codice_esp`
  (nullable), `stato_codice` (`proposto`|`confermato`|null), `tubo` e `finitura` (solo profili; unici per
  organizzazione), `descrizione`, `immagine_url`, `um_esp`, `prezzo_esp`, `prezzo_at`, `prezzo_errore` (bool),
  `costo_manuale` (righe senza codice), `spessore` (vetri), `q` e `m` (accessori), `ordine`, `created_at`,
  `updated_at`.
- **Il resto non cambia forma**: l'archivio produce il `ListinoInox` che usano già progetti, editor e calcolo,
  con una funzione pura `listinoDaArchivio(impostazioni, articoli)`:
  - profili con prezzo valido → `prices.over["tubo|finitura"] = €/m`;
  - accessori → `acc`; vetri → `vetri` (€/m²) più un nuovo `spessori` (mm) per tipo;
  - `prices.kg`, `prices.gasket`, `cut` restano nelle impostazioni dell'organizzazione (`inox_listino.dati`).
- **Passaggio dal listino di oggi**: alla prima apertura, se l'organizzazione non ha articoli, si creano dal
  listino attuale (€/m forzati → profili senza codice con costo manuale; accessori; vetri con il loro €/m²).
- **Proposta dei codici**: funzione pura che legge le descrizioni dei tubolari (`TUBOLARE QUADRO|RETTANGOLO INOX
  AISI 304 GREZZO|SATINATO AxB[xs]MM. LUNGHEZZA nMM.`) e restituisce `{tubo, finitura, codice, lunghezzaBarra}`
  per le misure presenti nel catalogo del motore. Non sovrascrive mai un codice confermato.
- **Aggiornamento**: una server action per articolo (`aggiornaPrezzoArticoloInox(id)`), chiamata dal browser 3 alla
  volta con avanzamento; ogni chiamata usa `getPrezzoLive` e scrive prezzo, data ed esito nella riga.
- **Editor**: Fase 1 prende tipi di vetro, spessori e accessori dall'archivio; un tipo di vetro del progetto che non
  è più in archivio resta selezionato e funzionante.

## Scelte mie (da controllare)

- La scheda Profili mostra solo le righe che esistono: quelle create da **«Proponi codici da ESP»** (un pulsante che
  aggiunge le proposte per i tubi trovati nel catalogo e non ancora in archivio) e quelle aggiunte a mano
  (tubo + finitura). Non si creano 458 righe vuote.
- Il reparto passato al servizio prezzi è quello dell'articolo in `catalogo_articoli`; foto e unità di misura vengono
  da lì e si rinfrescano a ogni lettura del prezzo.
- `salvaListinoInox` resta per le sole impostazioni (€/kg, guarnizione, taglio barre); accessori, vetri e €/m dei
  tubi arrivano dall'archivio. Il pulsante «Aggiungi dal listino» dell'editor diventa «dall'archivio».
- Una riga con codice si può comunque forzare a mano (costo manuale) se il prezzo ESP non va bene: vince il manuale,
  segnato come tale.

## Lasciato a chi costruisce

- Disposizione fine delle tabelle, filtri (es. «solo da confermare», «solo con codice»), ordinamento.
- Come mostrare foto e disegni (miniatura nella riga, anteprima grande al tocco).
- Caricamento di una foto per le righe a mano (facoltativo).
