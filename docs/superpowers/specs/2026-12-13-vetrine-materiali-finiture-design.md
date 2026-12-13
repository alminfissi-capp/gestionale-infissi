# Vetrine: materiale (inox / ferro) e finiture — design

Data: 2026-12-13. Estende `2026-12-12-vetrine-inox` e `2026-12-13-archivio-inox-esp-design.md`.

## Perché
Le vetrine si fanno in **acciaio inox** (satinato, lucido, grezzo) o in **ferro** (nero, zincato). Oggi WinStudio conosce
solo inox satinato e grezzo, e nella progettazione si può scegliere qualsiasi tubo del catalogo del motore, anche quelli
che non si trovano. L'utente vuole: progettare solo con i profili che ha messo in archivio, vedere ogni tubo scritto con
la sigla della finitura (es. `40x20x2.S`), e non sbagliare mai mescolando ferro e acciaio.

## Regole dell'utente
- Una vetrina è **tutta di un materiale**: inox oppure ferro. Mai mescolati.
- Dentro lo stesso materiale le finiture si mescolano liberamente (satinato + lucido, nero + zincato).
- Nella progettazione si usano **solo i profili presenti in archivio** (misura + finitura). Un profilo aggiunto
  all'archivio diventa subito disponibile. Una misura in archivio solo satinata si sceglie solo satinata (scelta A).
- Sigle: inox **S** satinato, **L** lucido, **G** grezzo; ferro **N** nero, **Z** zincato. Scrittura `40x20x2.S`.
- Ferro: stesse misure A×B dell'inox, spessori **1,5 – 2 – 3**.
- Anche i profili di ferro si collegano a ESP (reparto Ferro di Edilsider) o ad altri fornitori, come l'inox.

## Approcci considerati
- **Un archivio con due elenchi (Inox / Ferro), finitura a 5 valori, materiale ricavato dalla finitura e salvato
  sulla vetrina** (scelto): un solo editor e un solo motore; impossibile mescolare.
- Editor separato per il ferro: tutto doppio, ogni correzione in due posti.
- Una sola lista di finiture senza materiale: permetterebbe proprio il mescolamento da evitare.

## Design

### Finiture e materiale (puro, `lib/inox/finiture.ts` nuovo)
- `Finitura = 'sat' | 'lucido' | 'grezzo' | 'nero' | 'zincato'`; `Materiale = 'inox' | 'ferro'`.
- Tabella unica: valore → sigla (S/L/G/N/Z), nome ("satinato"...), materiale. Funzioni: `sigla(f)`, `nomeFinitura(f)`,
  `materialeDi(f)`, `finitureDi(materiale)`, `etichettaTubo(k, f)` → `40x20x2.S`, `50x10x1,5.G` (x minuscola come
  l'esempio dell'utente, spessore con la virgola italiana, sigla dopo il punto).
- Spessori del ferro: 1,5 – 2 – 3. Le misure del ferro sono quelle del catalogo del motore con quegli spessori (il
  catalogo ha già le misure inox da 1 a 6 mm; nessuna misura nuova). Peso al metro: quello del catalogo inox
  (il ferro pesa ~1% meno: differenza trascurabile, usata solo per i tubi senza prezzo) — scelta mia.

### Motore (minimo, solo dati e nomi)
- `finName` del motore: nomi delle 5 finiture (oggi `f === 'sat' ? 'satinato' : 'grezzo'` — il lucido diventerebbe
  "grezzo" nella distinta). Unica riga di logica toccata; i test del motore restano uguali.
- `prices.kg` passa da `{sat, grezzo}` a tutte e 5 le chiavi; `pm` (prezzo al metro) le legge già per nome.
- **Etichette (scelta dell'utente, A):** anche le scritte che produce il motore — titoli del piano barre, colonna
  Profilo della distinta e del CSV, scritte dei tubi sul disegno (`lab`) — mostrano `40x20x2.S`. Si tocca solo la
  visualizzazione (`kname`/`lab`/`finName` e dove il motore le compone), mai un calcolo; i test di calcolo restano uguali.
- Il resto del motore non cambia.

### Database
- `inox_articoli.finitura` CHECK allargato ai 5 valori. L'indice unico (tubo, finitura) resta (la finitura dice il materiale).
- `inox_vetrine.materiale text NOT NULL DEFAULT 'inox' CHECK (materiale IN ('inox','ferro'))`: tutte le vetrine di oggi
  restano inox.
- Impostazioni (`inox_listino.dati.prices.kg`): 5 €/kg; quelli mancanti valgono 0 (vedi avvisi).

### Archivio (pagina Archivio inox)
- Scheda Profili con due elenchi: **Inox** e **Ferro** (interruttore in alto). Aggiunta di un profilo: misura (solo
  quelle del motore; per il ferro solo spessori 1,5/2/3) + finitura del materiale. Ogni riga mostra `40x20x2.S`.
- Collegamento a ESP o a un altro fornitore come oggi (finestra «Aggiungi / collega»).
- «Proponi codici da ESP»: inox satinato/grezzo/**lucido** AISI 304 (reparto 5); ferro **nero/zincato** (reparto 2,
  descrizioni tipo `TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.`, misura prima della finitura),
  spessori 1,5/2/3, solo misure del motore.
- €/kg: tre per l'inox, due per il ferro, nell'elenco del materiale.
- Catalogo ESP locale verificato (13/12): reparto 2 ha 538 tubolari, es. `TQN402 | TUBOLARE QUADRO 40X40X2MM. NERO S235J2H
  LUNGHEZZA 6000MM. | BR`, `TQZ301,5 | TUBOLARE QUADRO 30X30X1,5MM. ZINCATO DX51D+Z LUNGHEZZA 6000MM.`,
  `TRN40101,5 | TUBOLARE RETTangolo 40X10X1,5 mm. NERO - S235J2H - ...` (maiuscole/minuscole e trattini variabili);
  inox lucido come l'inox di oggi: `TUBOLARE RETTANGOLO INOX AISI 316 LUCIDO 40X20X1,5MM.` (finitura prima della misura;
  si propongono solo AISI 304 come oggi).

### Vetrina
- «Nuova vetrina» chiede il materiale (Inox / Ferro). Ferro: i tubi della vetrina d'esempio passano alla stessa misura
  con finitura nero; quelli che in archivio non ci sono restano segnati (vedi sotto).
- Il materiale si può cambiare dalla Fase 1: chiede la finitura di arrivo (es. nero o zincato) e porta ogni tubo alla
  stessa misura con quella finitura; i tubi la cui combinazione non è in archivio (o con spessore che il ferro non ha)
  prendono comunque la finitura del nuovo materiale (mai mescolati) e vengono segnalati uno per uno come «non in
  archivio» — scelta mia.
- Il server (`normalizzaProgetto`) porta ogni finitura che non è del materiale della vetrina alla prima finitura del
  materiale (inox → satinato, ferro → nero): una vetrina salvata non mescola mai — scelta mia.
- `finituraGenerale()`, `articoliDaListino` e `normalizza` imparano le 5 finiture (oggi solo sat/grezzo) — scelta mia.
- **Progettazione:** il menu del tubo è uno solo e mostra le voci dell'archivio del materiale, scritte `40x20x2.S`
  (raggruppate quadri / rettangolari); sceglie insieme misura e finitura. Un tubo già nella vetrina che non è in archivio
  resta, con `(non in archivio)`, e compare un avviso.
- **Finitura generale** (Fase 1): bottoni con le finiture del materiale; porta tutti i tubi a quella finitura, avvisando
  dei tubi che in quella finitura non sono in archivio (restano come sono).
- Ovunque si vede un tubo (progettazione, costi, distinta, piano barre, stampa officina, documenti) si legge
  `etichettaTubo`, cioè `40x20x2.S`, o il nome della finitura per esteso dove c'è una colonna «Finitura».
- **Avvisi** nella vetrina: tubo non in archivio; tubo senza prezzo con €/kg della sua finitura a 0.
- **Blocco (scelta dell'utente, A):** la vetrina si salva comunque, ma «Trasferisci nel preventivo» si rifiuta finché
  c'è un tubo non in archivio o un tubo senza prezzo (nessun €/m e €/kg della sua finitura a 0), e dice quali. Il
  controllo è sul server (stessa funzione pura usata per gli avvisi), non solo nel browser.
- Il vetro e gli accessori non cambiano.

### Preventivo
- Nota della riga trasferita: «Materiale: inox» / «ferro» e «Finiture: satinato, lucido» (tutte quelle usate), al posto
  di «Tubolare: satinato e grezzo».
- Il prezzo resta ricalcolato sul server con `calcolaVetrina`.

## Compatibilità
- Vetrine e archivio di oggi: tutto inox, finiture sat/grezzo invariate, stessi prezzi.
- `normalizza.ts` oggi forza a `sat` ogni finitura sconosciuta: accetta le 5.
- Progetti con listino copiato vecchio (solo `kg.sat`/`kg.grezzo`): le altre finiture valgono 0 → avviso.

## Fuori
- Misure nuove fuori dal catalogo del motore; tubi tondi; ferro in spessori diversi da 1,5/2/3.
- Rinominare la sezione «Vetrine inox».
