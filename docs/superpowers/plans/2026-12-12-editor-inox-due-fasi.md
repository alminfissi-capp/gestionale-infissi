# Editor vetrina inox in due fasi — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'editor della vetrina inox passa a 3 passi (Disegno · Progettazione · Costi) con il disegno sempre fermo e gli strumenti che scorrono accanto.

**Architecture:** Si riorganizzano i componenti esistenti di `components/inox/editor/`: `PassoForma` diventa `FaseDisegno`, `PassoTubi` diventa `FaseProgettazione`, `PassoVetri` si smonta in 4 componenti usati dalle due fasi. Da `lg` l'editor occupa esattamente l'altezza del `<main>` (che è il contenitore che scorre in `LayoutShell`, padding `lg:p-6`): testata e barra fisse, disegno che riempie la sua cella, colonne con `overflow-y-auto`. Sotto `lg` il disegno è `sticky top-0` e la pagina scorre. Unica logica nuova: la finitura generale, pura e testata.

**Tech Stack:** Next.js 16, React 19 + React Compiler, Tailwind/shadcn, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-editor-inox-due-fasi-design.md`

## Global Constraints

- Motore originale intatto: nessuna modifica a `lib/inox/motore/core.js`, `catalogo.js`, `index.js`, `index.d.ts`.
- Nessuna modifica a calcolo prezzi, trasferimento, documenti officina, database, action.
- `npm run lint` a zero; niente letture di `ref.current` nel render, niente `useCallback` che il compilatore rifiuta.
- Pulsanti e campi alti 44 px (`h-11`), testo base; nessun elenco tagliato.
- Rispondere e scrivere i testi dell'interfaccia in italiano.
- `?passo=` vecchi: `forma` → `disegno`; `tubi`, `vetri` → `progettazione`; sconosciuto → `disegno`.

## Review Focus

1. Testata che va a capo (nome progetto lungo, schermo stretto `lg`): da `lg` la pagina non deve mai scorrere; si accorcia il disegno, non compare la barra di scorrimento del `<main>`.
2. Rotella del mouse: sopra il disegno della sezione fa zoom, sopra la colonna degli strumenti la fa scorrere; la colonna scorre fino in fondo (ultimo accessorio visibile sopra la barra).
3. Finitura generale con tubi grezzi in un nodo **non usato** dal disegno: deve dire "Satinati", non "Miste" (test nel Task 1).
4. Tornando alla Fase 2 dopo aver cambiato la forma in Fase 1 (es. tolto l'ultimo fisso): il nodo scelto prima non è più usato → si apre il primo nodo usato, senza errori.
5. Telefono/tablet in verticale: il disegno sticky non copre gli strumenti né la barra in basso; i campi restano raggiungibili scorrendo.

---

### Task 1: Finitura generale (logica pura)

**Files:**
- Create: `lib/inox/finitura.ts`
- Test: `lib/inox/finitura.test.ts`

**Interfaces:**
- Produces:
  - `type FinituraGenerale = Finitura | 'miste'`
  - `finituraGenerale(p: ProgettoInox): FinituraGenerale` — solo tubi dei nodi usati (`E.usedNodes(p)`); nessun tubo → `'sat'`.
  - `tubiConFinitura(p: ProgettoInox, f: Finitura): number` — conta i tubi dei nodi usati con quella finitura.
  - `applicaFinitura(q: ProgettoInox, f: Finitura): void` — mette `f` a tutti i tubi di **tutti** i nodi (muta la bozza di `modifica`).

- [ ] **Step 1: test che falliscono**

```ts
describe('finitura generale', () => {
  it('progetto di esempio: dice quello che c\'è nei nodi usati', () => {
    const p = E.migrate(E.defaultProject())
    applicaFinitura(p, 'sat')
    expect(finituraGenerale(p)).toBe('sat')
    applicaFinitura(p, 'grezzo')
    expect(finituraGenerale(p)).toBe('grezzo')
  })
  it('un tubo diverso in un nodo usato = miste, e si contano', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    p.nodes.TA.items[0].fin = 'grezzo'
    expect(finituraGenerale(p)).toBe('miste')
    expect(tubiConFinitura(p, 'grezzo')).toBe(1)
  })
  it('tubi grezzi in un nodo NON usato non contano', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    const nonUsato = (Object.keys(E.NODES) as NodoId[]).find(k => !E.usedNodes(p)[k])!
    p.nodes[nonUsato].items.push({ ...p.nodes.TA.items[0], id: 9999, fin: 'grezzo' })
    expect(finituraGenerale(p)).toBe('sat')
    expect(tubiConFinitura(p, 'grezzo')).toBe(0)
  })
  it('applicaFinitura tocca anche i nodi non usati', () => {
    const p = E.migrate(E.defaultProject())
    applicaFinitura(p, 'grezzo')
    for (const n of Object.values(p.nodes)) for (const i of n.items) expect(i.fin).toBe('grezzo')
  })
  it('il prezzo scende passando a grezzo', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    const sat = E.calc(p).mProf
    applicaFinitura(p, 'grezzo')
    expect(E.calc(p).mProf).toBeLessThan(sat)
  })
})
```

- [ ] **Step 2:** `npx vitest run lib/inox/finitura` — Expected: FAIL (modulo mancante).
- [ ] **Step 3:** implementare `lib/inox/finitura.ts` con le firme sopra.
- [ ] **Step 4:** `npx vitest run lib/inox/finitura` — Expected: 5 passed.
- [ ] **Step 5:** commit `feat(inox): finitura generale dei tubi`.

### Task 2: Passi e testata compatta, contenitore a disegno fermo

**Files:**
- Create: `lib/inox/passi.ts`, `lib/inox/passi.test.ts`
- Modify: `components/inox/editor/EditorVetrina.tsx`, `components/inox/editor/DisegnoSezione.tsx` (prop `className` per l'altezza al posto di `h-[55vh] min-h-72`, default invariato), `components/inox/editor/SvgMotore.tsx` (nessun cambio di firma: `className` esiste già)

**Interfaces:**
- Produces:
  - `PASSI_EDITOR = ['disegno', 'progettazione', 'costi'] as const`, `type PassoEditor`
  - `passoDaParametro(v: string | null): PassoEditor`
  - In `EditorVetrina`: da `lg` la radice dell'editor è `lg:h-[calc(100dvh-3rem)] lg:flex lg:flex-col` (3rem = padding verticale `lg:p-6` del `<main>`), testata e barra `shrink-0`, area del passo `lg:flex-1 lg:min-h-0`.

- [ ] **Step 1: test che falliscono**

```ts
it('passi nuovi e link vecchi', () => {
  expect(passoDaParametro('disegno')).toBe('disegno')
  expect(passoDaParametro('forma')).toBe('disegno')
  expect(passoDaParametro('tubi')).toBe('progettazione')
  expect(passoDaParametro('vetri')).toBe('progettazione')
  expect(passoDaParametro('costi')).toBe('costi')
  expect(passoDaParametro(null)).toBe('disegno')
  expect(passoDaParametro('boh')).toBe('disegno')
})
```

- [ ] **Step 2:** `npx vitest run lib/inox/passi` — Expected: FAIL.
- [ ] **Step 3:** implementare `passoDaParametro`.
- [ ] **Step 4:** `npx vitest run lib/inox/passi` — Expected: PASS.
- [ ] **Step 5:** `EditorVetrina`: 3 passi (Disegno «forma, vetri, accessori» · Progettazione «nodi e tubi» · Costi «minuti, barre, prezzo»); testata su una riga da `lg` (Indietro, posizione, quantità, passi, stato); avvisi del motore passati come prop `avvisi` alle fasi (vanno in cima alla colonna degli strumenti); radice e area del passo con le classi del contenitore. Per ora `disegno` → `PassoForma` + `PassoVetri`, `progettazione` → `PassoTubi` (sostituiti nei Task 4-5).
- [ ] **Step 6:** `npx tsc --noEmit -p . && npx eslint components/inox lib/inox` — Expected: nessun output.
- [ ] **Step 7:** commit `feat(inox): editor in tre passi, contenitore a disegno fermo`.

### Task 3: PassoVetri smontato in componenti

**Files:**
- Create: `components/inox/editor/SceltaVetri.tsx`, `ElencoAccessori.tsx`, `VetroNodo.tsx`, `Guarnizione.tsx`
- Delete: `components/inox/editor/PassoVetri.tsx` (a fine Task, quando nessuno lo usa più → nel Task 4)

**Interfaces:**
- Produces (tutti `{ v: Vetrina }` più quanto indicato):
  - `SceltaVetri({ v, listino })`: per ante e fissi tipo + €/m² (+ spessore se «Altro»), riga riassuntiva pezzi; `sceltaVetro` identica a oggi (prezzo listino, spessore del tipo, `E.centerGlass` su TA o TF+MF).
  - `ElencoAccessori({ v, listino })`: elenco e aggiunta di oggi, invariati.
  - `VetroNodo({ v, node })`: vetro del nodo (A per TA, F per TF/MF; niente per MA/AA), tipo e spessore in sola lettura con «cambia in Fase 1», pulsante **Centra il vetro** (`modifica(q => E.centerGlass(q, node))`).
  - `Guarnizione({ v })`: €/m (non negativo) e metri/costo totali.

- [ ] **Step 1:** creare i 4 componenti spostando il codice da `PassoVetri` (nessuna logica nuova eccetto `VetroNodo`).
- [ ] **Step 2:** `PassoVetri` diventa la composizione dei 4 (comportamento invariato finché il Task 4 non lo elimina).
- [ ] **Step 3:** `npx tsc --noEmit -p . && npx eslint components/inox` — Expected: nessun output.
- [ ] **Step 4:** commit `refactor(inox): vetri, accessori e guarnizione come componenti`.

### Task 4: Fase 1 · Disegno

**Files:**
- Create: `components/inox/editor/FaseDisegno.tsx`, `components/inox/editor/FinituraGenerale.tsx`
- Modify: `EditorVetrina.tsx`
- Delete: `PassoForma.tsx`, `PassoVetri.tsx`

**Interfaces:**
- Consumes: Task 1 (`finituraGenerale`, `tubiConFinitura`, `applicaFinitura`), Task 2 (classi contenitore, prop `avvisi`), Task 3 (`SceltaVetri`, `ElencoAccessori`).
- Produces: `FaseDisegno({ v, listino, selC, onSeleziona, avvisi })`; `FinituraGenerale({ v })`.

- [ ] **Step 1:** `FinituraGenerale`: due pulsanti Satinati/Grezzi (acceso quello di `finituraGenerale`), con «Miste: N tubi grezzi» quando miste. Click: se `finituraGenerale(p) === 'miste'` e ci sono tubi dell'altra finitura → `confirm("N tubi sono grezzi: li rendo tutti satinati?")` (testo con la finitura giusta); poi `modifica(q => applicaFinitura(q, f))` (un solo passo di Annulla).
- [ ] **Step 2:** `FaseDisegno`: da `lg` griglia `grid-cols-[3fr_2fr] h-full`; a sinistra il disegno frontale (trascinamenti e tocco di oggi, da `PassoForma`) con `SvgMotore className="h-full"`; a destra colonna `overflow-y-auto` con: avvisi, schemi pronti, misure L×H, `PannelloRiquadro`, `SceltaVetri`, `FinituraGenerale`, `ElencoAccessori`. Sotto `lg`: disegno `sticky top-0 z-10 h-[45dvh] bg-white`, colonna sotto.
- [ ] **Step 3:** `EditorVetrina` usa `FaseDisegno`; eliminare `PassoForma.tsx` e `PassoVetri.tsx`.
- [ ] **Step 4:** `npx tsc --noEmit -p . && npx eslint components/inox` — Expected: nessun output.
- [ ] **Step 5:** commit `feat(inox): fase 1 disegno con disegno fermo`.

### Task 5: Fase 2 · Progettazione

**Files:**
- Create: `components/inox/editor/FaseProgettazione.tsx`
- Modify: `EditorVetrina.tsx`, `DisegnoSezione.tsx` (se serve solo `className`)
- Delete: `PassoTubi.tsx`

**Interfaces:**
- Consumes: Task 1 (`finituraGenerale`), Task 2, Task 3 (`VetroNodo`, `Guarnizione`), `DisegnoSezione`.
- Produces: `FaseProgettazione({ v, avvisi })`.

- [ ] **Step 1:** da `lg` griglia `grid-cols-[minmax(16rem,1fr)_2fr_minmax(16rem,1fr)] h-full`:
  - sinistra (`overflow-y-auto`): pulsanti dei nodi usati + aiuto del nodo; tubi della sezione con tubo e finitura (riga cliccabile = seleziona); «Aggiungi un tubo» con finitura iniziale = `finituraGenerale(p)` se non `'miste'`, altrimenti `'sat'` (stato del form inizializzato così e riallineato quando cambia nodo);
  - centro: `DisegnoSezione` a tutta altezza (`className="h-full"`) + riga di aiuto sotto;
  - destra (`overflow-y-auto`): avvisi; tubo selezionato (taglio, ruota, elimina, lato del riporto — oggi dentro la riga) o «Tocca un tubo»; `VetroNodo`; `Guarnizione`; quote della sezione, contatti e giochi.
  - Tasti frecce/Canc invariati.
  Sotto `lg`: nodo `sticky top-0 z-10 h-[45dvh]`, poi colonna sinistra, poi destra.
- [ ] **Step 2:** `EditorVetrina` usa `FaseProgettazione`; eliminare `PassoTubi.tsx`.
- [ ] **Step 3:** `npx tsc --noEmit -p . && npx eslint components/inox` — Expected: nessun output.
- [ ] **Step 4:** commit `feat(inox): fase 2 progettazione con parametri attorno al nodo`.

### Task 6: Verifica e documentazione

**Files:**
- Modify: memoria `project_vetrine_inox.md`, `PRD.md` (fuori dal repo)

- [ ] **Step 1:** `npm test` — Expected: tutti verdi.
- [ ] **Step 2:** `npm run lint` — Expected: nessun problema.
- [ ] **Step 3:** `RESEND_API_KEY=x npm run build` — Expected: exit 0, rotte `/rilievo/inox/...` presenti.
- [ ] **Step 4:** aggiornare memoria e PRD (3 passi, disegno fermo, finitura generale ricavata e non salvata).
- [ ] **Step 5:** controllo a mano dei 5 punti di Review Focus (dall'utente, in produzione o con `npm run dev`).
