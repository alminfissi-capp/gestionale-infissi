# QR della commessa, etichette e certificati — design

Data: 2026-11-29 · Stato: approvato dall'utente in chat ("Procedi")

## Perché

L'utente vuole attaccare sul serramento un'etichetta con un QR. Chi lo inquadra
con WinStudio deve arrivare alla commessa e vederne i documenti. Lo stesso QR
deve stare su ogni PDF della commessa: chi stampa un disegno tecnico per
l'officina lo ricollega alla commessa da cui viene. In più, ogni commessa ha
bisogno di un posto dove mettere i certificati dei serramenti e i file di
lavorazione, in qualsiasi formato.

## Obiettivi

1. Ogni commessa ha un QR che porta a `/produzione/{commessaId}`.
2. Pulsante "Stampa QR" che stampa etichette adattate alla stampante scelta.
3. Ogni PDF della commessa aperto dal visualizzatore di WinStudio ha il QR su
   ogni pagina.
4. Sezione "Certificati e file di lavorazione" nella commessa di Produzione.

## Non obiettivi (per ora)

- Uso del QR da parte del cliente o di chi non ha un account: è il passo
  successivo, quando arriveranno i certificati per il cliente. Oggi il QR è solo
  interno e passa dal login.
- Un'etichetta diversa per ogni serramento ("Pos. 3 di 8").
- Uno scanner dentro l'app: basta la fotocamera del telefono.

## Anti-obiettivi (sarebbe un fallimento anche se funziona)

- Alterare gli originali in archivio.
- Far finire il QR sulla copia firmata della conferma d'ordine rimandata al
  fornitore, o sul PDF d'ordine inviato per email.
- Il QR che copre il contenuto di un disegno tecnico in modo da renderlo
  illeggibile.

## Scelte decise con l'utente

- **Il QR si aggiunge quando il PDF si apre, non quando si salva** (opzione B).
  L'originale resta pulito, vale da subito anche per i PDF già caricati e c'è un
  solo punto da toccare. Scartata l'opzione A (QR scritto nel file al
  salvataggio): toccava sei percorsi di caricamento e alterava i documenti
  firmati e quelli dei fornitori.
- **Solo uso interno**: il QR contiene l'indirizzo della pagina di Produzione,
  protetta da login e dal permesso `produzione`.
- **Stampa affidata alla stampante scelta**: niente formato fisso
  dell'etichetta. Due modalità: etichetta singola che si adatta alla carta
  (stampante di etichette o A4), e foglio A4 a griglia da ritagliare.
- **Posizione del QR sui PDF**: piccolo, in basso a destra di ogni pagina, con
  il numero di commessa scritto accanto.

## Come si costruisce

### 1. QR e indirizzo

- Libreria `qrcode` (npm), l'unica dipendenza nuova: SVG lato server per
  l'etichetta, PNG lato browser per i PDF.
- Contenuto del QR: `{origin}/produzione/{commessaId}`. Lato server l'origine è
  `NEXT_PUBLIC_APP_URL`, lato browser `window.location.origin`.
- Logica pura in `lib/qr-commessa.ts`, con test: indirizzo del QR, testo
  dell'etichetta e posizione del QR sulla pagina PDF (gestendo crop box e
  `/Rotate` come fa già `posizioneSuPdf` per il timbro delle conferme).

### 2. Ritorno dopo il login

Oggi `proxy.ts` manda chi non è loggato a `/login` e il login porta sempre a
`/preventivi`. Si aggiunge `?da=<percorso>`: il proxy lo scrive, il login ci
torna dopo l'accesso. Si accettano solo percorsi interni (iniziano con `/`, non
con `//`, niente schema), per non aprire un redirect verso siti esterni.

### 3. Stampa dell'etichetta

- Rotta `app/(print)/produzione/[commessaId]/qr/page.tsx`, con
  `requireAccesso('produzione')`, nel layout di stampa già esistente.
- **Etichetta singola**: `@page { margin: 0 }` senza `size`, così vale la carta
  della stampante. QR, numero commessa e cliente (Nome Cognome) dimensionati in
  `vmin` per riempire la pagina mantenendo le proporzioni. Le copie si scelgono
  nella finestra di stampa.
- **Foglio A4 da ritagliare**: `@page { size: A4 }`, griglia di etichette uguali
  con linee di taglio leggere, in due grandezze (piccola e media).
- Pulsante "Stampa QR" nell'intestazione di `ProduzioneCommessa`.

### 4. QR sui PDF nel visualizzatore

- `DialogVisualizzatore` riceve una prop opzionale
  `qr?: { url: string; numero: string }`. Se c'è e il file è un PDF, il browser
  scarica il file, ci timbra il QR su ogni pagina con `pdf-lib` (già nel
  progetto), lo mostra da un blob URL e "Apri a schermo intero" usa lo stesso
  blob. Stampa e download dal lettore PDF del browser escono quindi col QR.
- Se la timbratura fallisce (PDF cifrato o danneggiato) si mostra l'originale,
  con un avviso discreto: il documento si deve poter vedere comunque.
- Le immagini e gli altri formati si mostrano come oggi.
- **Dove si passa `qr`**: documenti di Produzione, allegati e PDF degli ordini
  di una commessa, file del fornitore di una commessa, documenti lato contabile.
- **Dove NON si passa**: la schermata di firma della conferma
  (`FirmaConferma`), gli ordini di magazzino senza commessa e ogni flusso che
  genera, archivia o invia un PDF. Il QR esiste solo nella copia mostrata.
- **Lato contabile** (`DialogDocumenti`): oggi "Visualizza" apre l'URL firmato
  in una scheda nuova. Passa al `DialogVisualizzatore` con il QR. Il pulsante
  "Condividi" resta sull'originale.

### 5. Certificati e file di lavorazione

- Due nuovi tipi in `TIPI_DOCUMENTO_PRODUZIONE`: `certificato` (Certificato) e
  `file_lavorazione` (File di lavorazione). Restano in `documenti_commessa` e nel
  bucket `commesse-docs`, separati dal contabile come gli altri tipi di
  produzione. Nessuna migrazione: `tipo_documento` è testo.
- Riquadro dedicato "Certificati e file di lavorazione" nella pagina di
  Produzione, con il suo caricamento: qualsiasi formato (nessun `accept`), a
  più file, con `caricaDocumentoCommessa` (dal browser a Supabase).
- I file non apribili nel browser (DXF, STEP, ecc.) si scaricano invece di
  aprirsi nel visualizzatore.
- Il riquadro documenti esistente smette di mostrare questi due tipi, per non
  averli in due posti.

## Ordine di consegna

Ogni parte va online da sola:
1. QR, ritorno dopo il login, stampa dell'etichetta.
2. QR sui PDF nel visualizzatore, Produzione e contabile.
3. Sezione certificati e file di lavorazione.

## Lasciato a chi costruisce

- Le misure esatte del QR sui PDF (indicativamente 16-18 mm di lato, margine di
  circa 6 mm) e del testo, purché resti leggibile dal telefono stampato su A4.
- Il limite di dimensione per i file di lavorazione: resta quello attuale di
  20 MB (`LIMITE_BYTE_DOCUMENTO`), a meno che il bucket non ne permetta di più
  senza toccare altro. *Scelta di Claude.*
- La grafica del riquadro e dei pulsanti, in linea con `DocumentiProduzione`.
