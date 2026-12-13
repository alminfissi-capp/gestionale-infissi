# Archivio inox: articoli di altri fornitori — design

Data: 2026-12-13. Estende `2026-12-13-archivio-inox-esp-design.md`.

## Perché
Nell'archivio inox (profili, accessori, vetri) oggi si collegano solo articoli del catalogo ESP di Edilsider, oppure si
scrive una riga a mano senza fornitore. L'utente compra anche da altri fornitori (Came, Medisystem, Profilsider, ...)
e vuole: scegliere il fornitore, poi scrivere il codice oppure sceglierlo dall'elenco di quel fornitore.

## Scelta dell'utente (opzione A)
Un articolo di un altro fornitore vive nel **catalogo del Magazzino** (`catalogo_articoli`, con `fornitore_principale_id`
e `prezzo_acquisto`). Se il codice non c'è, lo si crea lì dalla stessa finestra. L'archivio inox tiene solo il
collegamento; il prezzo cambiato nel Magazzino arriva da solo all'inox.

## Approcci considerati
- **Collegamento + prezzo letto dal Magazzino a ogni caricamento** (scelto): una sola fonte del prezzo.
- Copiare il prezzo nella riga inox: più semplice, ma un prezzo cambiato nel Magazzino non arriverebbe (contro la scelta A).
- Lettore ESP anche per gli altri: gli altri fornitori non hanno un sito da leggere.

## Design
- **DB:** `inox_articoli.fornitore_id uuid NULL REFERENCES fornitori(id) ON DELETE SET NULL`. Riga di altro fornitore =
  `fornitore_id` + `codice` (codice del Magazzino, univoco per organizzazione), `codice_esp` NULL. Le righe ESP restano come sono.
- **Prezzo:** `caricaArchivio` (usata da archivio e progetti inox) legge per le righe con `fornitore_id` la riga di
  `catalogo_articoli` per codice e mette in un campo calcolato `prezzo_catalogo` (+ `um`, immagine/foto). Ordine del costo
  in `costoArticolo`: costo a mano → prezzo del Magazzino → prezzo ESP. Per i profili il prezzo del Magazzino passa da
  `costoAlMetro` (a barra o a metro, lunghezza barra dalla riga inox), come per ESP.
- **Finestra "Aggiungi / collega"** (sostituisce "Cerca in ESP" in Profili, Accessori, Vetri): in alto il fornitore
  (tendina, Edilsider per primo). Con Edilsider = ricerca ESP di oggi, solo articoli Edilsider. Con un altro fornitore =
  ricerca nei suoi articoli del Magazzino (elenco paginato anche senza testo) + pulsante **"Nuovo codice"**: codice,
  descrizione, unità (pezzo / barra / metro / m²), lunghezza barra se a barra, prezzo di acquisto → crea l'articolo nel
  Magazzino con quel fornitore e lo collega.
- **Riga in tabella:** mostra fornitore e codice; il prezzo si modifica sul posto e si scrive nel Magazzino
  (`prezzo_acquisto`), non nella riga inox. "Riga a mano" resta com'è.
- **Correzione:** la ricerca ESP oggi mostra anche gli articoli non Edilsider del catalogo (15) e collegandoli il prezzo
  ESP fallisce: la ricerca ESP filtra per il fornitore Edilsider.

## Regole e casi
- Codice nuovo già presente nel Magazzino con un altro fornitore → errore che dice quale fornitore lo ha (il codice è
  univoco per organizzazione), nessuna creazione.
- Profilo: si collegano solo articoli a barra o a metro (regola di oggi, `collegabileAProfilo`).
- Articolo cancellato dal Magazzino → la riga inox resta, senza prezzo ("articolo non più nel Magazzino").
- Fornitore Edilsider riconosciuto dal nome (contiene "EDILSIDER") — scelta mia.

## Fuori
- Prezzi automatici dagli altri fornitori. Cambiare il fornitore di un articolo del Magazzino dall'inox.
