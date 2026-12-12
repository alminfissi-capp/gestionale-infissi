# Editor vetrina inox in due fasi, disegno sempre fermo — design

Data: 2026-12-12 · Segue: `2026-12-12-vetrine-inox-design.md` (in produzione dallo stesso giorno)

## Perché

Usando l'editor appena pubblicato l'utente vuole lavorare come in progettazione: **il disegno sta fermo**, gli
strumenti gli scorrono accanto, e il lavoro va in **due fasi**. Prima un'impostazione generale (forma, vetri,
satinato o grezzo, accessori), poi la progettazione dei nodi con tutti i parametri attorno al disegno e il prezzo
che cambia dal vivo. Il caso tipico: tutto satinato, ma il fermavetro interno grezzo perché non si vede, e il
prezzo scende.

## Obiettivi

1. **Disegno fermo, strumenti che scorrono.** Su PC e tablet in orizzontale (da `lg` in su) lo schermo
   dell'editor non scorre: il disegno sta a sinistra (circa 3/5 della larghezza) per tutta l'altezza utile, la
   colonna degli strumenti a destra scorre per conto suo. Zoom, spostamento e trascinamenti nel disegno restano
   come oggi. Scelta dell'utente: disposizione **A** della bozza.
2. **Tre passi invece di quattro**: 1 **Disegno** · 2 **Progettazione** · 3 **Costi**.
3. **Fase 1 · Disegno** — a sinistra il disegno frontale (montanti, traversi e divisione ante trascinabili, tocco
   sul riquadro per sceglierlo, come oggi). A destra, nell'ordine:
   - schemi pronti, misure L × H;
   - riquadro scelto (il pannello di oggi: tipo, misure, cerniere, soglia, divisioni);
   - **vetri**: tipo del vetro delle ante e dei fissi (scelta di oggi, spostata qui), con il suo €/m²;
   - **finitura generale dei tubi**: Satinati / Grezzi;
   - **accessori** con quantità (l'elenco di oggi, spostato qui).
4. **Fase 2 · Progettazione** — al centro la sezione del nodo scelto, ferma, con zoom e tubi trascinabili (come il
   passo Tubi di oggi). Attorno:
   - **a sinistra**: elenco dei nodi usati; tubi del nodo con tubo, ruolo e **finitura per ogni tubo**
     (satinato/grezzo), aggiunta di un tubo;
   - **a destra**: tubo selezionato (posizione, rotazione, ruolo, quote), **vetro** (spessore, centratura),
     guarnizione (€/m), contatti/avvisi del nodo.
   La finitura di un tubo vale per **quel tubo del nodo in tutta la vetrina** (scelta dell'utente: non per singolo
   pezzo tagliato). Il prezzo nella barra in basso si aggiorna a ogni modifica.
5. **Fase 3 · Costi** — invariata (minuti, tabella costi e ricarichi, tubi €/m, barre e tagli). Qui non c'è un
   disegno: la pagina scorre normalmente.
6. **Finitura generale e finiture dei singoli tubi** (proposta approvata con la Fase 2):
   - la finitura generale non è un dato salvato: si **ricava** dai tubi dei nodi usati — tutti satinati →
     "Satinati", tutti grezzi → "Grezzi", altrimenti "Miste" (nessun pulsante acceso, scritta "Miste: N tubi
     grezzi");
   - premere Satinati/Grezzi mette quella finitura **a tutti i tubi di tutti i nodi**; se prima le finiture erano
     miste chiede conferma: «3 tubi sono grezzi: li rendo tutti satinati?». Un solo passo di Annulla;
   - un tubo aggiunto in Fase 2 nasce con la finitura generale se c'è, altrimenti satinato.

## Non obiettivi

- L'archivio articoli inox (profili, accessori, vetri con codice, descrizione, disegno, costo) e il collegamento ai
  prezzi ESP: **progetto successivo**, con un suo documento. Qui listino e prezzi restano come sono.
- Finitura per singolo pezzo tagliato (richiederebbe di cambiare il motore).
- Nessuna modifica a motore (`lib/inox/motore/core.js`, `catalogo.js`), calcolo prezzi, trasferimento, documenti
  officina, database.

## Anti-obiettivi (sarebbe un fallimento anche se funziona)

- Il disegno che scorre via mentre si regola un parametro in basso nella colonna.
- Una modifica in Fase 2 che non si vede subito sul disegno e sul prezzo.
- La finitura generale che cambia da sola i tubi messi a mano senza chiedere.

## Vincoli

- Motore originale intatto; la finitura sta già nel progetto (`item.fin` per ogni tubo di ogni nodo).
- React 19 + React Compiler: niente letture di `ref.current` nel render, lint a zero.
- Logica pura (finitura generale) in `lib/inox/` con test Vitest.
- Telefono e tablet in verticale (sotto `lg`): non c'è spazio per affiancare. Il disegno resta **in alto, fermo**
  (sticky, circa 45% dell'altezza), gli strumenti sotto scorrono con la pagina. In Fase 2 le due colonne di
  parametri vanno una sotto l'altra, sotto il nodo.
- I link vecchi con `?passo=` continuano a funzionare: `forma` → Disegno, `tubi` e `vetri` → Progettazione.
- Stile WinStudio: pulsanti alti 44 px, testo base, nessun elenco tagliato.

## Approcci

1. **Riorganizzare l'editor esistente** (scelto): stessi componenti e stessa logica (forma, sezioni, vetri,
   accessori, costi), nuova disposizione e nuovo ordine dei passi. Rischio basso, nessun dato nuovo.
2. Fase 1 e Fase 2 come pagine separate: ricarica a ogni passaggio, stato diviso tra due pagine, nessun vantaggio.
3. Tutto in una schermata: troppo affollata, il contrario delle due fasi chieste.

## Il come, già deciso

- `EditorVetrina`: 3 passi (`disegno`, `progettazione`, `costi`), testata compatta su una riga da `lg` (Indietro,
  posizione, quantità, passi, stato salvataggio) per lasciare altezza al disegno; barra in basso invariata.
- Un contenitore di passo con disegno fisso: da `lg` altezza = schermo meno testata e barra (`100dvh` meno le
  due), griglia `[3fr_2fr]` in Fase 1 e `[1fr_2fr_1fr]` in Fase 2; il disegno riempie la sua cella, le colonne
  hanno `overflow-y-auto`.
- Fase 1 = `PassoForma` + scelta vetro e accessori presi da `PassoVetri` + finitura generale.
- Fase 2 = `PassoTubi` + spessore/centratura vetro e guarnizione presi da `PassoVetri`.
- Gli avvisi del motore ("Da controllare: …") stanno in cima alla colonna degli strumenti, non sopra il disegno
  (scelta mia: così non rubano altezza al disegno).
- Cambiare il tipo di vetro in Fase 1 fa quello che fa oggi: prezzo €/m² dal listino, spessore del tipo e vetro
  ricentrato nei nodi (`centerGlass`).
- `PassoVetri` sparisce come passo: i suoi pezzi diventano componenti (`SceltaVetri`, `ElencoAccessori`,
  `VetroNodo`, `Guarnizione`) usati dalle due fasi.
- Nuove funzioni pure in `lib/inox/finitura.ts`:
  `finituraGenerale(p): 'sat' | 'grezzo' | 'miste'` (solo nodi usati), `tubiConFinitura(p, f): number` (nodi
  usati), `applicaFinitura(p, f): void` (tutti i nodi, sulla bozza di `modifica`).

## Lasciato a chi costruisce

- Larghezze esatte, punti di rottura intermedi, ordine fine dei blocchi nelle colonne.
- Come mostrare l'effetto sul prezzo del cambio finitura (basta il prezzo in basso che cambia; un "−38 €" accanto
  è un di più facoltativo).
