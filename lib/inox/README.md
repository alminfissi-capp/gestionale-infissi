# Motore inox (lib/inox)

Copiato da serramenti-inox-v3.zip (Dropbox ESTENSIONI). Solo l'involucro UMD e' diventato ESM; unica aggiunta a calc(): `stima`.

## Regole
- Unità: millimetri e euro. Lingua dell'interfaccia e dei documenti: italiano.
- Ogni progetto caricato da fuori passa da `InoxEngine.migrate()` (aggiorna anche il formato v1).
- Non spostare calcoli nell'interfaccia: se serve un numero nuovo, aggiungilo a `calc()` nel motore e copri con un test.
- Dopo ogni modifica al motore: `npm test`. I valori nei test sono stati verificati a mano: se cambiano, chiedi all'utente.
- Il motore deve restare utilizzabile anche lato server (Node) per generare preventivi e schede senza browser.
- Valori da utente / DB sono testo: nei template HTML/SVG usare sempre `util.esc()`.

## 3. Modello dati (vedi `schema/progetto.schema.json`)

- `frame`: vista frontale. `L`, `H` esterni telaio; `cols[]` da sinistra con larghezza asse-asse (`w`, `null` = automatica)
  e `soglia`; ogni colonna ha `rows[]` dall'alto con `h` e `type` = `F` fisso, `A` anta (`hinge`), `AA` due ante (`split`, `active`).
- `nodes`: sezioni. `TA` è il master di telaio e anta; gli altri riprendono da lì.
  Coordinate sezione: X nel piano del serramento verso il vano, Y profondità. In `MA`/`MF`/`AA` l'asse è X = 0.
- Profili: `k` chiave catalogo `AxBxS` (es. `40x40x2`), `fin` `sat|grezzo`, `role`, `cut` `45|90`, `rot`.
- `prices.over["40x40x2|sat"]` = prezzo €/m forzato (da offerta); altrimenti peso × €/kg.
- `acc[].m` = moltiplicatore: `v` serramento, `a` per anta, `p` per apertura, `d` per doppia anta, `f` per fisso.

Un progetto = un serramento. Per più serramenti in una commessa WinStudio tiene un array di progetti e somma i `calc().net`.

## 4. Cosa conviene collegare al database di WinStudio

| Dato | Oggi | In WinStudio |
|---|---|---|
| Progetto | localStorage / file .json | tabella `serramenti_inox` (id, commessa_id, json, totale, aggiornato_il) |
| Listino profili | `prices` nel progetto | tabella listino fornitore → `inox:prices` o `p.prices` prima di `calc` |
| Accessori | `acc` nel progetto | anagrafica articoli WinStudio → `inox:accessories` |
| Cliente | campo testo | anagrafica clienti WinStudio |
| Preventivo | download .html | `E.html.quote(p)` salvato o convertito in PDF lato server |
| Distinta officina | download .csv/.html | `E.csv.cutList(p)`, `E.html.sheet(p)` |

Per i fatti (prezzi, codici articolo, sconti) il gestionale resta la fonte; il progetto conserva una copia
per poter rifare il calcolo identico anche se il listino cambia dopo.

## 5. Funzioni del motore

| Funzione | Restituisce |
|---|---|
| `defaultProject()` | progetto di esempio (porta 2 ante 1880×2550) |
| `migrate(p)` | progetto valido e aggiornato (accetta anche il formato v1) |
| `params(p)` | quote derivate dai nodi: `AT` telaio→anta, `AM` asse→anta, `dgA` anta→vetro, `gT`, `gM`, `tFaceAll`, `mHalfAll`… |
| `layout(p)` | colonne, campi con `box`, `leaves[]` (ante con vetro), `glass` dei fissi, `mullions`, `transoms`, `warn` |
| `pieces(p)` | distinta: `{mark, k, f, el, part, len, ang, q, refs}` |
| `optimize(p, pieces)` | barre per profilo: `{k, f, bars:[{cuts, free}], over}` |
| `calc(p)` | tutto quanto sopra + `glass`, `gask`, `acc`, `lab`, `hours`, `cost`, `net`, `iva`, `tot`, `warn` |
| `usedNodes(p)` | quali nodi servono al disegno attuale |
| `nodeRects(p, id)`, `contacts(rects, tol)`, `gasket(p, id)`, `centerGlass(p, id)` | sezioni e verifiche |
| `ops.splitV / splitH / removeCol / removeRow / moveMullion / moveTransom / moveSplit` | modifiche alla griglia |
| `applyPreset(p, key)`, `PRESETS` | schemi pronti |
| `svg.front`, `svg.node`, `html.quote`, `html.sheet`, `text.quote`, `csv.cutList` | disegni e documenti |

## 6. Regole di calcolo (da conoscere prima di modificarle)

- Telaio: lunghezze dal filo esterno del sotto-profilo (`d` = distanza dal filo telaio). 45° → lato lungo; 90° → montanti passanti.
  Se una colonna non ha soglia, i montanti vanno a pavimento (45/90) e i traversi inferiori si fanno solo sotto le colonne con soglia.
- Montanti intermedi: tra le facce interne del telaio alla stessa profondità (`tFace`); vanno a pavimento se una colonna vicina non ha soglia.
- Traversi intermedi: tra facce di telaio o montante alla stessa profondità (`mHalf`).
- Ante: rientro dal confine del campo = `AT` (telaio), `AM` (montante), `gPav` (pavimento); due ante divise con `gCen`.
- Fermavetri dei fissi: per lato si usa il nodo del supporto (TF o MF), abbinati per ordine di posizione.
- Ottimizzazione: best-fit decreasing per profilo+finitura, intestatura a inizio barra, lama tra i pezzi.

