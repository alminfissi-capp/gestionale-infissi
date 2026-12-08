# Serie attivate e cartelle di accessori per la voce disegnata — design

Data: 2026-12-08. Prima di tre richieste sul rilievo grafico (le altre, dopo e separate:
telaio dentro un telaio; tutto usabile su tablet vale per tutte).

## Perché
Nell'editor della voce disegnata la serie si sceglie scrivendo in "Aggiungi serie…": la lista
non si vede finché non scrivi, non è intuitivo. Gli accessori ("Aggiungi accessorio") si
sfogliano dall'intero catalogo FP PRO (~21.000) e non tengono conto della serie. L'utente vuole:
scegliere una o più serie in modo semplice e, in base a quelle, vedere solo i profili e gli
accessori pertinenti. Gli accessori pertinenti li decide lui, in cartelle collegate alle serie.

## Obiettivi
1. In *Rilievo Misure → Impostazioni* una nuova scheda **"Serie e accessori"**:
   - attivare le serie di FP PRO che si usano (le altre, es. PVC, non compaiono nell'editor);
   - per ogni serie attivata, creare **una o più cartelle** (nome libero);
   - in ogni cartella aggiungere accessori **per codice dal catalogo FP PRO** (ricerca come
     `DialogAccessorioFp`), toglierli. Lo stesso accessorio può stare in più cartelle.
   - Salvato nel database (Supabase), condiviso da tutti i dispositivi dell'organizzazione.
2. Nell'editor della voce disegnata la scelta delle serie diventa a **caselle grandi da toccare**
   (nome + descrizione), solo le serie attivate, più di una accendibile.
3. Con le serie accese:
   - Profili (scheda 2): come oggi, solo le barre delle serie accese (`profiliDelleSerie`).
   - "Aggiungi accessorio" (scheda 3): mostra gli accessori delle cartelle delle serie accese,
     raggruppati per serie > cartella, con ricerca testo dentro l'elenco. **Funziona senza rete.**
4. Tablet: tutto toccabile col dito (bersagli ≥ 44px), nessuna funzione persa a schermo stretto.

## Non obiettivi
- Il sistema **non aggiunge niente da solo**: la cartella decide solo cosa si vede nella scelta.
- Nessun cambio alla voce FP (rilievo veloce con struttura FP PRO): lì gli accessori restano
  quelli di oggi.
- Nessun prezzo/calcolo nuovo sulla voce disegnata (resta esclusa dal calcolo).
- Non si modifica il catalogo FP PRO (solo lettura, come sempre).

## Anti-obiettivi
- Perdere l'accesso al catalogo intero: se un accessorio non è in nessuna cartella deve restare
  raggiungibile (vedi sotto).
- Un'assegnazione fatta in ufficio che si perde perché il tablet sincronizza dopo (stesso
  rischio già risolto per `assegnazioni_grafico`: non toccare quel meccanismo).

## Approcci considerati
- **A. Tre tabelle vere (scelta dall'utente).** Serie attivate, cartelle, voci delle cartelle;
  RLS per organizzazione; copia nel dispositivo per l'uso offline. Modifiche concorrenti su
  cartelle diverse non si pestano; filtro per serie immediato.
- B. Un unico JSON nelle impostazioni dell'organizzazione: più rapido, ma ogni salvataggio
  riscrive tutto (due persone insieme = una perde le modifiche) e cresce male. Scartato.
- C. Marcare gli accessori con le serie, senza cartelle: contraddice la richiesta. Scartato.

## Design

### Database (migrazione)
```
rilievo_serie_attive
  id uuid pk, organization_id uuid not null default get_user_organization_id(),
  serie_fp_id int not null,          -- fp_serie.fp_id
  ordine int not null default 0,
  created_at timestamptz default now(),
  unique (organization_id, serie_fp_id)

rilievo_cartelle_accessori
  id uuid pk, organization_id uuid not null default get_user_organization_id(),
  serie_fp_id int not null,          -- la serie a cui appartiene
  nome text not null,
  ordine int not null default 0,
  created_at, updated_at timestamptz

rilievo_cartelle_accessori_voci
  id uuid pk, organization_id uuid not null default get_user_organization_id(),
  cartella_id uuid not null references rilievo_cartelle_accessori(id) on delete cascade,
  codice text not null,
  serie_accessorio text not null default '',  -- "serie" dell'accessorio in FP PRO (come AccessorioAggiunto.serie)
  descrizione text,
  ordine int not null default 0,
  unique (cartella_id, codice, serie_accessorio)
```
RLS: select/insert/update/delete con `organization_id = get_user_organization_id()`.
Disattivare una serie **non** cancella le sue cartelle (si riattiva e ritornano); cancellare una
cartella chiede conferma e cancella le sue voci.

Nota: la serie dei profili (`fp_serie.fp_id`, numero) e la "serie" degli accessori FP
(`fp_accessori.serie`, testo, es. AUTOMAZIONI) sono cose diverse: la cartella è collegata alla
prima, l'accessorio porta con sé la seconda solo per distinguere codici uguali.

### Server actions (`actions/rilievo-serie.ts`)
Lettura completa (serie attive con nome/descrizione da `fp_serie`, cartelle, voci) in una
chiamata; scritture puntuali: attiva/disattiva serie, riordina, crea/rinomina/cancella cartella,
aggiungi/togli voce. Ogni action con `createClient()` + `getOrgId()`; letture con `selectAll()`.

### Copia nel dispositivo (offline)
Dexie nuova versione (15) con una tabella che tiene l'ultima lettura completa (come
`fpNomiBrevi`). Si aggiorna aprendo l'editor o le Impostazioni quando c'è rete; senza rete si
usa la copia. L'editor legge sempre dalla copia + aggiornamento in sottofondo.

### Impostazioni → scheda "Serie e accessori"
- In alto: serie attivate (caselle, con riordino) + "Attiva serie" che apre l'elenco di tutte le
  serie FP visibili, con ricerca.
- Tocco su una serie → le sue cartelle; "Nuova cartella"; tocco su una cartella → i suoi
  accessori, "Aggiungi accessorio" (stessa ricerca di `DialogAccessorioFp`: marchio > serie o
  testo; serve rete), cestino per togliere.
- Layout a colonne su tablet orizzontale (serie | cartelle | accessori), una colonna alla volta
  con Indietro su schermo stretto.

### Editor voce disegnata
- La scelta serie esce da `PannelloProfili` e diventa un pulsante **"Serie"** nella barra
  dell'editor, visibile in tutte e tre le schede (serve in cantiere per gli accessori e in
  ufficio per i profili). Mostra le serie accese (es. "Serie: S70, S90"); toccandolo si apre una
  finestra con le caselle delle serie attivate, accendi/spegni.
- Il dato resta `DisegnoGrafico.serie: number[]` (nessun cambio di formato). Una serie accesa in
  passato e poi disattivata in Impostazioni resta nella voce e si vede (spegnibile), non sparisce.
- Se non ci sono serie attivate in Impostazioni: messaggio con collegamento alla scheda.
- "Aggiungi accessorio" nella voce disegnata: elenco dalle cartelle delle serie accese
  (serie > cartella > accessori, ricerca testo, quantità come oggi). In fondo il pulsante
  **"Cerca in tutto il catalogo"** apre la ricerca di oggi (serve rete) per i casi fuori cartella.
  Nessuna serie accesa = si apre direttamente la ricerca di oggi.

## Scelte fatte da Claude (da verificare leggendo)
1. Una serie può avere più cartelle (l'utente non ha risposto; con una sola non cambia nulla).
2. Pulsante "Serie" nella barra dell'editor invece che dentro la scheda Profili.
3. "Cerca in tutto il catalogo" resta come uscita di sicurezza.
4. Serie disattivata: le cartelle restano, le voci già fatte la tengono.
5. Solo la voce disegnata usa le cartelle; la voce FP no.

## Lasciato a chi costruisce
Nomi dei componenti, forma esatta della tabella Dexie, riordino (frecce o trascinamento),
test puri sul raggruppamento serie > cartella > accessori e sul filtro.
