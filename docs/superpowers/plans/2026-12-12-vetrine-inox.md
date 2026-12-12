# Vetrine inox — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portare il programma "serramenti inox" in WinStudio come "Vetrine inox" dentro "Rilievi e progettazione": editor in 4 passi con lo stile di WinStudio, costi come i rilievi FP, trasferimento delle vetrine come righe del preventivo.

**Architecture:** Il motore originale (`engine/catalog.js`, `engine/core.js`) entra in `lib/inox/motore/` cambiando solo l'involucro (UMD → ESM); il prezzo si fa in `lib/inox/costi.ts` con `prezzoComeFp` sui materiali del motore e sui minuti scritti a mano. Dati in tre tabelle nuove + colonna `articoli_preventivo.config_inox`. L'interfaccia è React/shadcn; i disegni restano le stringhe SVG del motore, con interazioni sugli attributi `data-*` che il motore già emette.

**Tech Stack:** Next.js 16 App Router, React 19 + React Compiler, TypeScript, Supabase (RLS), Vitest, sharp, shadcn/ui, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-12-vetrine-inox-design.md`

**Sorgente originale:** `C:\Users\almin\Dropbox\Ufficio\-- LISTINI & CATALOGHI --\WIN STUDIO SOFTWARE\ESTENSIONI\serramenti-inox-v3.zip` (estrarre in una cartella vuota fuori dal repo). `ui/app.js` è il riferimento di comportamento per i Task 8-11: ogni interazione lì descritta va riprodotta.

## Global Constraints

- Unità: millimetri ed euro; interfaccia in italiano, parole da officina, pulsanti grandi, opzioni avanzate in sezioni a scomparsa.
- La logica di `engine/core.js` e `engine/catalog.js` non cambia; si possono solo aggiungere campi/funzioni. Test del pacchetto con gli stessi valori.
- Progetti caricati dal DB passano sempre da `InoxEngine.migrate()`. Valori utente in SVG/HTML sempre con `esc()`.
- Tabelle nuove: `organization_id uuid NOT NULL DEFAULT get_user_organization_id()`, RLS con `get_user_organization_id()`.
- Permessi: lettura `requireAccesso('rilievo')`, scrittura `requireAccesso('rilievo','scrittura')`, trasferimento anche `requireAccesso('preventivi','scrittura')`.
- Migrazioni: file in `supabase/migrations/`, applicate con `npx supabase db query --linked -f <file>` (mai `db push`).
- Cliente sempre "Nome Cognome". Ogni sottopagina ha `PulsanteIndietro`. Elenchi con `Paginazione` (60) — mai tagliati.
- React Compiler: nessuna lettura di `ref.current` in render; misure DOM (`clientWidth`) in `useState` via ResizeObserver.
- `npm run lint` resta a zero, `npm test` verde, `npm run build` (con `RESEND_API_KEY` fittizia) passa.
- Nome sezione: **"Rilievi e progettazione"**.

## Review Focus

1. **Prezzo diverso tra schermo e preventivo** — il trasferimento ricalcola sul server; se il listino del progetto è stato aggiornato dopo, il prezzo trasferito deve essere quello ricalcolato, uguale a quello che il passo 4 mostra dopo il ricaricamento. Test in Task 3 (`calcolaVetrina` deterministico sullo stesso input) e controllo in Task 12.
2. **Vetrina con progetto JSON vecchio o incompleto** (manca `acc`, `cut`, nodi) — deve aprirsi via `migrate()` senza errori. Test in Task 3.
3. **Minuti vuoti, negativi o non numerici** — trattati come 0, mai `NaN` nel prezzo. Test in Task 3.
4. **Doppio trasferimento sullo stesso preventivo** — la finestra chiede sostituire/aggiungere; "sostituisci" toglie solo le righe di quel progetto inox e non tocca righe FP. Test in Task 5 (`righeDaSostituire`).
5. **Utile nel Report interno** — una riga inox deve dare lo stesso utile di una riga FP con gli stessi numeri. Test in Task 5.

---

### Task 1: Motore inox dentro WinStudio

**Files:**
- Create: `lib/inox/motore/catalogo.js` (da `engine/catalog.js`), `lib/inox/motore/core.js` (da `engine/core.js`), `lib/inox/motore/index.d.ts`, `lib/inox/motore/index.js` (riesporta), `lib/inox/README.md` (contenuto di `INTEGRAZIONE_WINSTUDIO.md` §3, §5, §6 + regole del CLAUDE.md del pacchetto)
- Test: `lib/inox/motore/motore.test.ts`
- Modify (se serve per lint a zero): `eslint.config.mjs` — aggiungere `lib/inox/motore/*.js` agli ignore, motivando nel commento (codice esterno copiato senza modifiche)

**Interfaces:**
- Produces: `import { InoxEngine } from '@/lib/inox/motore'`; tipi `ProgettoInox`, `CalcInox`, `CellaLayout`, `NodoId = 'TA'|'TF'|'MA'|'MF'|'AA'`, `ProfiloItem`, `Accessorio` = `{c,d,q,m:'v'|'a'|'p'|'d'|'f',p}` da `index.d.ts`. `InoxEngine` espone esattamente l'oggetto restituito dal factory originale (`defaultProject, migrate, params, layout, nodeRects, contacts, gasket, centerGlass, glassObj, pieces, optimize, calc, usedNodes, ops, applyPreset, findCell, newId, allItems, util, svg, html, text, csv, CAT, SIZES, GLASS, ROLES, NODES, CELL_TYPES, ACC_MODES, PRESETS, VERSION, SCHEMA`).
- Aggiunta al motore (unica modifica alla logica, solo additiva): `calc(p)` restituisce anche `stima: { pezzi: number, giunti: number, cordoneM: number }` (= `pcs`, `corners`, `seamM` già calcolati dentro `calc`).

- [ ] **Step 1:** Portare i 6 test di `tests/engine.test.js` in `motore.test.ts` (Vitest, `describe/it/expect`), stessi valori; aggiungere:
```ts
it('stima della manodopera sulla porta 2 ante', () => {
  const C = InoxEngine.calc(InoxEngine.defaultProject())
  expect(C.stima.pezzi).toBe(34)
  expect(C.stima.giunti).toBe(22)
  expect(C.stima.cordoneM).toBeCloseTo(27.4, 1)
  expect(C.mat).toBeCloseTo(1505.03, 2)
})
```
- [ ] **Step 2:** `npx vitest run lib/inox` → FAIL (modulo mancante).
- [ ] **Step 3:** Copiare i due file sostituendo solo l'involucro UMD con `import C from './catalogo.js'` / `export default` del risultato del factory; aggiungere `stima` al `return` di `calc`. Scrivere `index.d.ts` con i tipi usati dai task successivi (non serve tipizzare l'interno).
- [ ] **Step 4:** `npx vitest run lib/inox` → PASS; `npm run lint` → zero.
- [ ] **Step 5:** Commit `feat(inox): motore serramenti inox in lib/inox`.

### Task 2: Tabelle, tipi e listino di partenza

**Files:**
- Create: `supabase/migrations/20261212100000_vetrine_inox.sql`, `types/inox.ts`, `lib/inox/listino.ts`
- Test: `lib/inox/listino.test.ts`

**Interfaces:**
- Produces (SQL): `inox_listino(organization_id PK uuid, dati jsonb NOT NULL, updated_at)`; `inox_progetti(id, organization_id, nome text NOT NULL, cliente_snapshot jsonb NOT NULL, config_prev_fp_id int, percentuali jsonb, listino jsonb NOT NULL, created_at, updated_at)`; `inox_vetrine(id, organization_id, progetto_id uuid REFERENCES inox_progetti ON DELETE CASCADE, ordine int NOT NULL DEFAULT 0, posizione text NOT NULL DEFAULT '', quantita int NOT NULL DEFAULT 1 CHECK (quantita > 0), progetto jsonb NOT NULL, minuti jsonb NOT NULL DEFAULT '{}', created_at, updated_at)`; `ALTER TABLE articoli_preventivo ADD COLUMN IF NOT EXISTS config_inox jsonb`; RLS + policy select/insert/update/delete per org su tutte e tre; indice `inox_vetrine(progetto_id)`.
- Produces (TS, `types/inox.ts`): `ListinoInox = { prices: { kg: {sat:number; grezzo:number}; gasket: number; over: Record<string, number> }; vetri: Record<string, number> /* €/m² per nome GLASS */; acc: Accessorio[]; cut: { bar:number; kerf:number; trim:number; rem:number; full:0|1 } }`; `MinutiFasi = Record<keyof OreVoce, number>`; `ProgettoInoxRow`, `VetrinaInoxRow` (colonne sopra); `ConfigInoxRiga = { progettoId: string; vetrinaId: string; progetto: ProgettoInox; minuti: MinutiFasi; calcolo: CalcoloVoce }`.
- Produces (`lib/inox/listino.ts`): `listinoIniziale(): ListinoInox` (da `defaultProject()`: `prices`, `acc`, `cut`, vetri tutti a 48 €/m²); `applicaListino(p: ProgettoInox, l: ListinoInox): ProgettoInox` (copia `prices`, `cut`, `acc`, e `glass.A.p`/`glass.F.p` = `l.vetri[tipo]` se presente; non tocca forma e nodi); `nuovaVetrina(l: ListinoInox, nome: string, cliente: string): ProgettoInox` (= `applicaListino(migrate(defaultProject()), l)` con `name`, `cliente`, `ditta: 'A.L.M. Infissi'`, `quote` e `lab` lasciati come sono — non usati).

- [ ] **Step 1:** Test: `applicaListino` cambia `prices.kg.sat` e `glass.A.p` e lascia invariati `frame` e `nodes`; `nuovaVetrina(listinoIniziale(), ...)` ha `calc().mat` uguale a `defaultProject()` con vetri 48 €/m² (1505.03).
- [ ] **Step 2:** `npx vitest run lib/inox/listino` → FAIL.
- [ ] **Step 3:** Scrivere migrazione, tipi e `listino.ts`.
- [ ] **Step 4:** Test → PASS. Applicare la migrazione: `npx supabase db query --linked -f supabase/migrations/20261212100000_vetrine_inox.sql`; verificare con una select su `information_schema.columns` che `config_inox` esista.
- [ ] **Step 5:** Commit `feat(inox): tabelle progetti/vetrine/listino e config_inox`.

### Task 3: Calcolo del prezzo di una vetrina

**Files:**
- Create: `lib/inox/costi.ts`
- Test: `lib/inox/costi.test.ts`

**Interfaces:**
- Consumes: `prezzoComeFp` (`lib/fppro/calcolo/prezzo.ts`), `ProfiloCalcolo`, `OreVoce`, `CalcoloVoce`, `RigaMateriale` (`lib/fppro/calcolo/*`), Task 1-2.
- Produces: `calcolaVetrina(progetto: unknown, minuti: Partial<MinutiFasi> | null, profilo: ProfiloCalcolo): { calc: CalcInox; voce: CalcoloVoce; stima: CalcInox['stima'] }` — `progetto` passa da `migrate`; `voce.materiali = calc.mat`; `voce.righe` = profili (gruppo `profili`, codice `"40x40x2|sat"`, descrizione `kname + finitura`, quantità metri, unità `m`, costo), vetri (`vetri`, unità `m²`), guarnizione (gruppo `accessori`, codice `GUARNIZIONE`), accessori (`accessori`, codice `c`, quantità `qt`, unità `pz`) — solo righe con costo o quantità > 0; `voce.ore` = minuti/60 per fase (non numerico o < 0 → 0); `voce.prezzo = prezzoComeFp(calc.mat, ore, profilo, 0)`; `voce.peso = calc.kgProf`; `voce.avvisi = calc.warn`; `voce.profilo = profilo`.
- Produces: `descrizioneSchema(progetto: ProgettoInox): string` — dalle celle di `layout()`: `F`→"fisso", `A`→"porta 1 anta", `AA`→"porta 2 ante", unite con " + " da sinistra a destra e dall'alto (es. "fisso + porta 1 anta + fisso"); `tipologiaRiga(p): string` = `Vetrina inox ${descrizioneSchema(p)} ${L}x${H}`.
- Produces: `profiloConPercentuali(base: ProfiloCalcolo, percentuali: PercentualiCalcolo | null): ProfiloCalcolo`.

- [ ] **Step 1:** Test (profilo: tutti i costi orari 30, `spese_generali 0.1`, `utile 0.2`, resto 0):
```ts
const r = calcolaVetrina(InoxEngine.defaultProject(), { taglio: 60, assemblaggio: 120 }, profilo)
expect(r.voce.prezzo.costoLavoro).toBeCloseTo(90, 6)
expect(r.voce.prezzo.costoPuro).toBeCloseTo(1595.027112, 5)
expect(r.voce.prezzo.imponibile).toBeCloseTo(2105.43578784, 5)
expect(r.voce.righe.reduce((s, x) => s + x.costo, 0)).toBeCloseTo(r.voce.materiali, 6)
```
più: minuti `{ taglio: NaN, posa: -5 }` e `null` → `costoLavoro` 0 e imponibile finito; progetto `{ frame: { L: 1000, H: 2200 } }` (incompleto) → nessuna eccezione, `calc.cnt` definito; stesso input due volte → stesso imponibile; `descrizioneSchema` dopo `applyPreset(p,'fpf')` = "fisso + porta 1 anta + fisso" (verificare il tipo delle celle del preset e adeguare l'atteso al preset reale).
- [ ] **Step 2:** `npx vitest run lib/inox/costi` → FAIL.
- [ ] **Step 3:** Implementare.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(inox): prezzo della vetrina come i rilievi FP`.

### Task 4: Nome "Rilievi e progettazione"

**Files:**
- Modify: `components/layout/Sidebar.tsx:52`, `types/permessi.ts:28`, `app/(dashboard)/rilievo/page.tsx:4`, `components/rilievo/MenuRilievo.tsx` (titolo + voce "Vetrine inox" `href: '/rilievo/inox'`, icona lucide `Store`, descrizione "Vetrine e porte in tubolare inox: disegno, tagli e costi"), `components/rilievo/ImpostazioniRilievo.tsx:79`, `app/(dashboard)/rilievo/impostazioni/page.tsx:4` ("Impostazioni Rilievi e progettazione").

- [ ] **Step 1:** Applicare i testi; `grep -rn "Rilievo Misure\|Rilievo misure" app components lib types` → nessun risultato.
- [ ] **Step 2:** `npm run lint` → zero. Commit `feat(rilievo): sezione Rilievi e progettazione`.

### Task 5: Righe inox nei preventivi e nei costi

**Files:**
- Modify: `types/preventivo.ts` (`config_inox?: ConfigInoxRiga | Record<string, unknown> | null` su `ArticoloPreventivoRow`), `lib/preventivo-costi.ts` (`speseFp` legge `config_fppro.calcolo.prezzo` **o** `config_inox.calcolo.prezzo` o `prezzo_inox`), `lib/preventivo-pubblico.ts` (toglie anche `config_inox`), `actions/contabilita-commessa.ts:135` e `app/(dashboard)/commesse/statistiche/page.tsx:190` (aggiungere `prezzo_inox:config_inox->calcolo->prezzo` alla select), `actions/preventivi.ts` (righe 570, 652, 926: passare `config_inox ?? null`; `aggiungiRigheRilievoAPreventivo` → terzo parametro `sostituisci: { rilievoId: string } | { progettoInoxId: string } | null`, aggiornare la chiamata in `actions/calcolo-fp.ts`), `components/preventivi/FormVoceLibera.tsx:177` (conserva `config_inox` in modifica come `config_fppro`).
- Create: `lib/inox/trasferimento.ts` — `righeDaSostituire(esistenti: { id: string; config_fppro: unknown; config_inox: unknown }[], s: { rilievoId: string } | { progettoInoxId: string } | null): string[]`.
- Test: `lib/inox/trasferimento.test.ts`, estendere `lib/preventivo-costi.test.ts`, `lib/preventivo-pubblico.test.ts`.

- [ ] **Step 1:** Test: `costiArticolo` di una riga `libera` con `config_inox.calcolo.prezzo = {costoPuro:100, costoIndustriale:110, provvigione:5, speseVarie:3}` → `spese` 18 (come la stessa riga con `config_fppro`); con `prezzo_inox` uguale → 18; `righeDaSostituire` con `{progettoInoxId:'P1'}` restituisce solo le righe con `config_inox.progettoId==='P1'` e mai righe con solo `config_fppro`; con `{rilievoId:'R1'}` comportamento di oggi; preventivo pubblico senza `config_inox`.
- [ ] **Step 2:** `npm test` → FAIL sui nuovi.
- [ ] **Step 3:** Implementare; `aggiungiRigheRilievoAPreventivo` usa `righeDaSostituire` e seleziona anche `config_inox`.
- [ ] **Step 4:** `npm test` → PASS; `npx tsc --noEmit` pulito.
- [ ] **Step 5:** Commit `feat(preventivi): righe inox con costi e sostituzione`.

### Task 6: Listino inox in Impostazioni

**Files:**
- Create: `actions/inox.ts` (inizia qui, cresce nei task 7 e 12), `components/inox/ListinoInox.tsx`
- Modify: `components/rilievo/ImpostazioniRilievo.tsx` (nuova sezione "Listino inox"), `app/(dashboard)/rilievo/impostazioni/page.tsx` (carica il listino)

**Interfaces:**
- Produces: `getListinoInox(): Promise<ListinoInox | { errore: string }>` (riga assente → `listinoIniziale()`); `salvaListinoInox(l: ListinoInox): Promise<{ ok: true } | { errore: string }>` (upsert, scrittura `rilievo`).
- UI: €/kg satinato e grezzo; guarnizione €/m; tabella prezzi €/m forzati (tubo dal catalogo `CAT` con stessa select raggruppata quadri/rettangolari + finitura + prezzo, aggiungi/togli); €/m² per ogni vetro di `GLASS`; accessori (codice, descrizione, quantità, "per" con le etichette dell'originale: per lavoro/anta/porta/doppia anta/fisso, prezzo; aggiungi/togli); taglio barre a scomparsa (barra, lama, intestatura, sfrido minimo, barre intere sì/no). Pulsante Salva con toast.

- [ ] **Step 1:** Implementare action e componente.
- [ ] **Step 2:** Verifica manuale con `npm run dev`: modifica €/kg, salva, ricarica → valore conservato. `npm run lint` zero.
- [ ] **Step 3:** Commit `feat(inox): listino inox in Impostazioni`.

### Task 7: Progetti inox: elenco e scheda progetto

**Files:**
- Create: `app/(dashboard)/rilievo/inox/page.tsx`, `app/(dashboard)/rilievo/inox/[id]/page.tsx`, `components/inox/ElencoProgettiInox.tsx`, `components/inox/SchedaProgettoInox.tsx`, `components/inox/ClienteProgettoInox.tsx`, `components/inox/MiniaturaVetrina.tsx`
- Modify: `actions/inox.ts`

**Interfaces:**
- Consumes: `StepCliente` (`components/preventivi/StepCliente.tsx`), `snapshotPerModulo`/`snapshotDalModulo` (`lib/rilievo-cliente.ts`), `nomeCliente` (`components/rilievo-fp/ElencoRilievi.tsx`), `getProfiliCalcoloFp` (`actions/calcolo-fp.ts`), `calcolaVetrina`, `profiloConPercentuali`, `nuovaVetrina`, `applicaListino`.
- Produces (`actions/inox.ts`): `getProgettiInox(pagina: number)` → `{ righe: { id, nome, cliente_snapshot, vetrine: number, imponibile: number, updated_at }[]; totale: number }` (pagine da 60, `lib/paginazione.ts`); `creaProgettoInox(nome: string, cliente: ClienteSnapshotRilievo): Promise<{ id } | { errore }>` (copia `getListinoInox()` in `listino`, `config_prev_fp_id` = profilo `ALM2026` o primo); `getProgettoInox(id)` → progetto + vetrine; `aggiornaProgettoInox(id, campi: Partial<{ nome; cliente_snapshot; config_prev_fp_id; percentuali }>)`; `aggiornaPrezziDalListino(id)` (ricopia listino e lo riapplica con `applicaListino` a ogni vetrina); `eliminaProgettoInox(id)`; `creaVetrina(progettoId)` → `{ id }` (da `nuovaVetrina`); `duplicaVetrina(id)`; `eliminaVetrina(id)`; `salvaVetrina(id, campi: Partial<{ progetto; minuti; posizione; quantita }>)` → `{ updated_at }`; `getProfiloCalcolo(configPrevFpId): ProfiloCalcolo` (stessa lettura di `fp_config_prev` di `calcolaRilievoFp`). `imponibile` di elenco/scheda = somma `calcolaVetrina(...).voce.prezzo.imponibile × quantita`, calcolata sul server.
- UI scheda progetto: PulsanteIndietro → `/rilievo/inox`; nome modificabile; cliente (Dialog con `StepCliente`, `showNumero={false}`); select profilo di calcolo + pulsante "Percentuali" (stessa finestra/logica di `CalcoloRilievo`: valori di partenza dal profilo, salvati in `percentuali`); elenco vetrine (miniatura `svg.front(p,{mini:1})`, posizione, L×H, schema, quantità, imponibile; apri / duplica / elimina); "Nuova vetrina"; `RiepilogoCosti` del progetto (vedi Task 11 per l'adattamento delle props); pulsanti "Aggiorna prezzi dal listino" (conferma), "Trasferisci in Preventivi" (Task 12), "Scheda officina", "Distinta di taglio" (Task 13).

- [ ] **Step 1:** Implementare actions e pagine.
- [ ] **Step 2:** Verifica manuale: crea progetto con cliente dall'anagrafica, aggiungi 2 vetrine, cambia quantità, elimina una → elenco e totali coerenti. Lint zero.
- [ ] **Step 3:** Commit `feat(inox): progetti e vetrine inox`.

### Task 8: Editor — guscio e passo 1 Forma

**Files:**
- Create: `app/(dashboard)/rilievo/inox/[id]/vetrina/[vid]/page.tsx`, `components/inox/editor/EditorVetrina.tsx`, `components/inox/editor/useVetrina.ts`, `components/inox/editor/SvgMotore.tsx`, `components/inox/editor/PassoForma.tsx`, `components/inox/editor/PannelloRiquadro.tsx`, `components/inox/editor/inox.css` (variabili `--gl --tel --mon --ant --fv --rip --ink --card --line` con i valori chiari dell'`index.html` originale, applicate a `.inox-disegno`)

**Interfaces:**
- Produces `useVetrina(iniziale: { id: string; progetto: unknown; minuti: MinutiFasi; updated_at: string })` → `{ p: ProgettoInox; calc: CalcInox; minuti; modifica(fn: (bozza: ProgettoInox) => void, opz?: { storia?: boolean }): void; setMinuti(m): void; annulla(); ripeti(); puoAnnullare; puoRipetere; stato: 'salvato'|'salvataggio'|'errore' }` — stato immutabile (clona, applica `fn`, sostituisce), storia di 100 passi come l'originale, salvataggio automatico `salvaVetrina` dopo 800 ms di quiete, avviso `beforeunload` se non salvato.
- Produces `SvgMotore({ svg: string; className?; onPointerDown?, onPointerMove?, onPointerUp?, onWheel?, viewBox? })` — inserisce la stringa del motore (`dangerouslySetInnerHTML`, la stringa è già escapata dal motore) e restituisce le coordinate SVG dell'evento (`getScreenCTM().inverse()`) agli handler.
- Editor: tab grandi dei 4 passi (Forma, Tubi, Vetri e accessori, Costi) sincronizzati con `?passo=`; barra in basso: Indietro / Avanti, Annulla / Ripeti, imponibile della vetrina, stato salvataggio; scorciatoie Ctrl+Z / Ctrl+Y (fuori dai campi); avvisi del motore (`calc.warn`, "nel nodo"→"nella sezione") sopra i passi; posizione e quantità della vetrina nella testata; PulsanteIndietro → scheda progetto.
- PassoForma: schemi pronti (`PRESETS`, miniatura `svg.front(t,{mini:1})`, toast "Schema applicato…"), L e H, disegno `svg.front(p,{edit:1,sel})` con: tocco su `[data-cell]` seleziona; trascinamento `[data-mul]`→`ops.moveMullion`, `[data-tra]`→`ops.moveTransom(j,k,y)`, `[data-split]`→`ops.moveSplit` (un solo passo di storia per trascinamento; nessun passo se non si è mosso). PannelloRiquadro = `drawCellPanel` dell'originale: tipo (Vetro fisso / Anta / Doppia anta con le tre icone), cerniere, ante uguali/larghezza anta sinistra, anta che si apre per prima, misure del riquadro, dividi affiancati / uno sopra l'altro / togli, "Misure precise" a scomparsa (larghezza colonna, altezza riquadro, soglia, spazio anta-pavimento, spazio tra due ante), stessi testi e toast.

- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** Verifica manuale (anche con l'emulazione touch del browser): applica "fisso + porta + fisso", trascina un montante, dividi un riquadro, Annulla due volte, ricarica la pagina → forma conservata. Lint zero.
- [ ] **Step 3:** Commit `feat(inox): editor vetrina, passo Forma`.

### Task 9: Passo 2 Tubi (sezioni)

**Files:**
- Create: `components/inox/editor/PassoTubi.tsx`, `components/inox/editor/DisegnoSezione.tsx`, `components/inox/editor/ElencoTubi.tsx`, `components/inox/editor/SceltaTubo.tsx`

**Interfaces:**
- Consumes: `useVetrina`, `SvgMotore`.
- Comportamento = PASSO 2 dell'originale: tab delle sezioni usate (`usedNodes`) con testo di aiuto `NODES[id].help`; disegno `svg.node(p,id,{edit:1,sel})` su griglia 5/10 mm con asse rosso per MA/MF/AA; vista (viewBox) per sezione con adatta/zoom +/−/rotellina/trascinamento a vuoto (la vista non entra nella storia né nel salvataggio); trascinamento `[data-id]` tubo con calamita sui bordi degli altri tubi (tolleranza 10 px a schermo) e passo 0,5 mm; `[data-g]` vetro; `[data-grp]` gruppo anta in MA (`nodes.MA.A`); tocco su `[data-gen]` → toast "Questo tubo è copiato da un'altra sezione: si cambia là."; frecce 0,5 mm (Maiusc 5 mm) e Canc sul tubo scelto. ElencoTubi: per ogni tubo ruolo con colore, SceltaTubo (catalogo quadri/rettangolari), finitura; sul selezionato taglio 45/90, Ruota, Elimina, lato del riporto; "Copiati da altre sezioni: …"; aggiungi tubo (ruolo tra `NODES[id].roles`, tubo, finitura; posizione al 15% della vista; taglio 45 per anta/telaio, 90 per gli altri; riporto con `side:'SX', ded:0`). Pannello informazioni: quote `params()` per sezione, campi `nodes.MA.A` e `frame.gCen`, guarnizioni sopra/sotto, tabella contatti/giochi/sovrapposizioni; toast di sovrapposizione dopo cambio tubo o rotazione.

- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** Verifica manuale: nella sezione "Telaio con anta" cambia il tubo anta in 50x50x2 → avviso sovrapposizione; trascinalo finché sparisce; il passo 4 mostra barre aggiornate. Lint zero.
- [ ] **Step 3:** Commit `feat(inox): editor vetrina, passo Tubi`.

### Task 10: Passo 3 Vetri e accessori

**Files:**
- Create: `components/inox/editor/PassoVetri.tsx`

**Interfaces:**
- Comportamento = PASSO 3 dell'originale: vetro ante e vetro fissi (tipo da `GLASS`; scegliendo un tipo si imposta lo spessore e si richiama `centerGlass` su TA o TF+MF; prezzo €/m² proposto dal listino del progetto `inox_progetti.listino.vetri[tipo]`, modificabile); riepilogo pezzi/misure/costo per tipo; guarnizione €/m e metri totali; accessori: casella "usa" (con memoria della quantità `q0` come l'originale), descrizione, quantità, "per" (per lavoro/anta/porta/doppia anta/fisso), prezzo, pezzi risultanti, totale; "Aggiungi accessorio" con scelta dagli accessori del listino del progetto oppure riga vuota.
- Il listino del progetto arriva come prop dalla pagina (Task 8 la carica con il progetto).

- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** Verifica manuale: cambia vetro ante in 66.2 → spessore e costi aggiornati; togli la spunta a un accessorio → totale accessori scende, rimetti → torna la quantità di prima. Lint zero.
- [ ] **Step 3:** Commit `feat(inox): editor vetrina, passo Vetri e accessori`.

### Task 11: Passo 4 Costi

**Files:**
- Create: `components/inox/editor/PassoCosti.tsx`
- Modify: `components/rilievo-fp/RiepilogoCosti.tsx` — props da `{ calcolo: CalcoloRilievo }` a `{ voci: VoceDaRiepilogare[]; barre?: { codice: string; barre: number }[] }`; aggiornare la chiamata in `CalcoloRilievo.tsx` (`voci={calcolo.voci} barre={calcolo.barre}`) senza cambiare il risultato.

**Interfaces:**
- Consumes: `calcolaVetrina`, `campiMinuti`/`minutiDaOre`/`oreDaMinuti` (`lib/fppro/calcolo/correzioni.ts`) per i campi, `RiepilogoCosti`, profilo del progetto (prop: `ProfiloCalcolo` già con percentuali, caricato dalla pagina con `getProfiloCalcolo` + `profiloConPercentuali`).
- Contenuto: minuti per fase (taglio, lavorazione, montaggio, assemblaggio, posa) con accanto l'aiuto del motore — "Pezzi da tagliare: N", "Giunti da saldare: N", "Cordoni: X m" (da `calc.stima`), testo "solo per aiutarti a stimare, non entra nel prezzo"; `RiepilogoCosti` con `voci=[{ quantita: 1, larghezza: L, altezza: H, calcolo: voce }]` e `barre` dalle barre del motore (`codice "40x40x2|sat"` → `bars.length`); per ogni tubo: barre, €/m (campo per forzare il prezzo da offerta → `prices.over`, vuoto = da €/kg), importo; disegno delle barre con i tagli e l'avanzo come l'originale; distinta di taglio (N., pezzo, tubo, lunghezza, tagli, q.tà); "Taglio barre" a scomparsa (barra, lama, intestatura, sfrido minimo, barre intere sì/no → `p.cut`).
- I minuti si salvano in `inox_vetrine.minuti` (non nel progetto del motore).

- [ ] **Step 1:** Adattare `RiepilogoCosti` e la sua chiamata; `npm test` verde.
- [ ] **Step 2:** Implementare `PassoCosti`.
- [ ] **Step 3:** Verifica manuale: scrivi 60 min taglio e 120 assemblaggio → imponibile coerente con la formula; forza €/m di un tubo → totale tubi cambia; pagina di calcolo di un rilievo FP esistente invariata. Lint zero.
- [ ] **Step 4:** Commit `feat(inox): passo Costi con la tabella dei rilievi`.

### Task 12: Trasferisci in Preventivi

**Files:**
- Modify: `actions/inox.ts`, `components/inox/SchedaProgettoInox.tsx`, `components/rilievo-fp/DialogTrasferimento.tsx` (etichetta del gruppo `rilievo` passabile come prop, default quella di oggi; per l'inox "Contengono già questo progetto")

**Interfaces:**
- Produces: `trasferisciInoxInPreventivi(progettoId: string, destinazione?: { preventivoId: string; sostituisci: boolean }): Promise<{ preventivoId: string; giaTrasferito: boolean } | { errore: string }>` — modellata su `trasferisciInPreventivi` (`actions/calcolo-fp.ts:420`): permessi `rilievo` + `preventivi` scrittura; ricalcola ogni vetrina sul server con `calcolaVetrina` (profilo da `fp_config_prev` + `percentuali`); nessuna vetrina → `{ errore: 'Aggiungi almeno una vetrina' }`; profilo mancante → errore come nei rilievi; riga `libera` per vetrina: `tipologia: tipologiaRiga(p)`, `note` (righe: `Posizione: …` se c'è, `Vetro ante: tipo`, `Vetro fissi: tipo` se ci sono fissi, `Tubolare: satinato|grezzo|satinato e grezzo`, `Accessori: ` descrizioni con quantità > 0, separate da virgola), `immagine_url` = PNG da `svg.front(p,{print:1})` con `sharp` in `preventivi-allegati/{orgId}/inox/{uuid}.png` (errore → `null`, la riga si crea), `quantita`, `prezzo_unitario` = imponibile arrotondato a 2 decimali, `prezzo_totale_riga`, `costo_acquisto_unitario` = materiali, `costo_posa` = `prezzo.costoLavoro`, `config_inox: { progettoId, vetrinaId, progetto, minuti, calcolo: voce }`, altri campi come nelle righe FP. Destinazione → `aggiungiRigheRilievoAPreventivo(id, articoli, sostituisci ? { progettoInoxId } : null)`; senza destinazione → nuovo preventivo con il cliente come nei rilievi (`clienteDelRilievo`, `createPreventivo`). `giaTrasferito` = esiste una riga con `config_inox->>progettoId`.
- Produces: `getPreventiviConProgettoInox(progettoId): Promise<string[]>` per `daRilievo` della finestra.
- Dopo il trasferimento: toast e `router.push('/preventivi/{id}')`, come nei rilievi.

- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** Verifica manuale: trasferisci un progetto con 2 vetrine in un preventivo nuovo → 2 righe con immagine, note, prezzo uguale al passo 4; ritrasferisci sullo stesso preventivo scegliendo "sostituisci" → ancora 2 righe, le altre righe intatte; Report interno: utile = imponibile − costo industriale (non gonfiato). Lint zero.
- [ ] **Step 3:** Commit `feat(inox): trasferimento delle vetrine in Preventivi`.

### Task 13: Scheda officina e distinta di taglio

**Files:**
- Create: `app/(print)/rilievo-inox/[id]/officina/page.tsx`, `app/api/inox/[id]/distinta/route.ts`
- Modify: `components/inox/SchedaProgettoInox.tsx`

**Interfaces:**
- Scheda officina: pagina di stampa che per ogni vetrina (con `name`/`cliente`/`ditta` riempiti dal progetto WinStudio prima di generare) inserisce `html.sheetBody(p)` del motore, una vetrina per pagina (`break-after: page`), titolo con posizione e quantità; pulsante Stampa.
- Distinta: `GET` → CSV unico `text/csv; charset=utf-8` con BOM, nome `{Nome Cognome cliente}_distinta_inox.csv`: per ogni vetrina una riga d'intestazione `Vetrina {n} – {posizione} – q.tà {quantita}` seguita dalle righe di `csv.cutList(p)`. Permesso `rilievo`.

- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** Verifica manuale: apri la scheda officina di un progetto con 2 vetrine → 2 pagine in anteprima di stampa; scarica la distinta → si apre in Excel con accenti corretti. Lint zero.
- [ ] **Step 3:** Commit `feat(inox): scheda officina e distinta di taglio`.

### Task 14: Verifica finale e memoria

**Files:**
- Modify: `C:\Users\almin\.claude\projects\...\memory\PRD.md` (sezione Vetrine inox), nuova memoria `project_vetrine_inox.md` + riga in `MEMORY.md` (invarianti: motore intoccabile, `config_inox` separato da `config_fppro`, prezzo sempre ricalcolato sul server, minuti a mano e stima solo di aiuto).

- [ ] **Step 1:** `npm test` → tutti verdi; `npm run lint` → zero; `RESEND_API_KEY=x npm run build` → ok.
- [ ] **Step 2:** Prova completa in locale: listino → progetto → vetrina "fisso + porta + fisso" → costi → trasferimento → preventivo → scheda officina.
- [ ] **Step 3:** Aggiornare PRD e memoria; commit `docs(inox): PRD e memoria vetrine inox`.
