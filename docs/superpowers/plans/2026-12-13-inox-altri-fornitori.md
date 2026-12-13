# Archivio inox: articoli di altri fornitori — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** collegare alle righe dell'archivio inox articoli del Magazzino di qualsiasi fornitore (scelti dall'elenco o creati col codice), con il prezzo letto dal Magazzino.

**Architecture:** colonna `inox_articoli.fornitore_id`; `caricaArchivio` arricchisce le righe con il prezzo di `catalogo_articoli` (campo calcolato `prezzo_catalogo`); `costoArticolo` lo usa dopo il costo a mano. La finestra di ricerca ESP diventa una finestra con scelta del fornitore.

**Tech Stack:** Next.js 16 server actions, Supabase (CLI `db query --linked -f`, mai `db push`), Vitest, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-13-inox-altri-fornitori-design.md`

## Global Constraints
- Tutte le action restituiscono `{ errore }`, mai lanciano verso il browser (messaggi nascosti in produzione).
- Permesso: `requireAccesso('rilievo')` per leggere, `('rilievo', 'scrittura')` per scrivere.
- Edilsider = fornitore il cui nome contiene "EDILSIDER" (senza maiuscole/minuscole).
- Unità per il codice nuovo: `PZ`, `BR`, `ML`, `MQ`; profili solo `BR`/`ML` (`collegabileAProfilo`).
- Elenchi paginati con `intervalloPagina` / `Paginazione` (mai "al massimo N").
- Pulsanti alti almeno `h-11`; testi in italiano.

## Review Focus
- Codice nuovo che esiste già nel Magazzino (anche con un altro fornitore): errore con il nome del fornitore, niente creato.
- Articolo del Magazzino cancellato dopo il collegamento: la riga inox resta, costo null, scritta "non più nel Magazzino".
- Riga di altro fornitore con `costo_manuale` scritto prima: vince il costo a mano (come per ESP).
- Profilo collegato a un articolo `BR` senza lunghezza barra: si usa la barra standard di `costoAlMetro`.
- Ricerca Edilsider non mostra più articoli di altri fornitori.

---

### Task 1: DB, tipi e costo dal Magazzino

**Files:**
- Create: `supabase/migrations/20261213140000_inox_fornitore.sql`
- Modify: `types/inox.ts`, `lib/inox/archivio.ts`, `lib/inox/archivio-db.ts`
- Test: `lib/inox/archivio.test.ts`, `lib/inox/archivio-db.test.ts`

**Interfaces:**
- Produces: `ArticoloInox.fornitore_id: string | null`, `ArticoloInox.fornitore_nome: string | null`, `ArticoloInox.prezzo_catalogo: number | null`, `ArticoloInox.um_catalogo: string | null`, `ArticoloInox.fuori_catalogo: boolean` (gli ultimi quattro calcolati, non colonne); `arricchisciDaCatalogo(articoli, righeCatalogo, fornitori): ArticoloInox[]` in `lib/inox/archivio-db.ts` (pura); `idEdilsider(fornitori: {id: string; nome: string}[]): string | null` in `lib/inox/archivio.ts`.

- [ ] **Step 1: test che falliscono**
  - `costoArticolo` di accessorio con `fornitore_id`, `prezzo_catalogo: 4.5` → `4.5`; con `costo_manuale: 3` → `3`; profilo `um_catalogo:'BR'`, `lunghezza_barra_mm: 6000`, `prezzo_catalogo: 30` → `5`; `fuori_catalogo: true` → `null`.
  - `arricchisciDaCatalogo`: riga con `fornitore_id` e codice presente → `prezzo_catalogo` = `prezzo_acquisto`, `um_catalogo`, immagine (`foto_url ?? immagine_url`), `fornitore_nome`; codice assente → `fuori_catalogo: true`, prezzo null; riga ESP (senza `fornitore_id`) invariata con `fornitore_nome` null.
  - `idEdilsider([{id:'a',nome:'CAME'},{id:'b',nome:'EDILSIDER SPA'}])` → `'b'`; nessuno → `null`.
- [ ] **Step 2:** `npx vitest run lib/inox/archivio` → FAIL (funzioni/campi mancanti).
- [ ] **Step 3:** migrazione `ALTER TABLE inox_articoli ADD COLUMN IF NOT EXISTS fornitore_id uuid REFERENCES fornitori(id) ON DELETE SET NULL;` applicata con `supabase db query --linked -f`. Tipi, `COLONNE_ARTICOLO` + `fornitore_id`, `rigaArticolo` (calcolati a null/false), `costoArticolo` (costo a mano → se `fornitore_id`: prezzo catalogo, profilo via `costoAlMetro(prezzo_catalogo, um_catalogo, lunghezza_barra_mm)` → ESP), `arricchisciDaCatalogo`; `caricaArchivio` legge i codici delle righe con `fornitore_id` da `catalogo_articoli` (`codice, prezzo_acquisto, um, immagine_url, foto_url`, `.in('codice', ...)` a blocchi di 200) e `fornitori(id, nome)` e chiama `arricchisciDaCatalogo`. `articoliDaListino`/`vuoto` mettono i campi nuovi.
- [ ] **Step 4:** `npx vitest run lib/inox` → PASS.
- [ ] **Step 5:** commit `feat(inox): articoli di altri fornitori con prezzo dal Magazzino (dati)`.

### Task 2: Action del fornitore

**Files:**
- Modify: `actions/inox-archivio.ts`, `lib/inox/esp.ts`
- Test: `lib/inox/esp.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces (in `actions/inox-archivio.ts`):
  - `fornitoriInox(): Esito<{ fornitori: {id: string; nome: string}[]; edilsider: string | null }>` (Edilsider primo, poi per nome)
  - `cercaCatalogoInox(fornitoreId: string, testo: string, pagina: number): Esito<{ righe: RigaCatalogoEsp[]; totale: number }>` — filtra `fornitore_principale_id`; testo vuoto ammesso solo se il fornitore non è Edilsider (elenco completo); sostituisce `cercaCatalogoEspInox`.
  - `collegaCodiceInox(id, codice)` invariata per Edilsider; se la riga del catalogo ha un fornitore diverso da Edilsider scrive `codice`, `fornitore_id`, `descrizione`, `immagine_url`, `costo_manuale: null`, azzera i campi ESP (`codice_esp`, `stato_codice`, `prezzo_esp`, ...).
  - `nuovoCodiceFornitore(a: { fornitoreId; codice; descrizione; um: 'PZ'|'BR'|'ML'|'MQ'; lunghezzaBarraMm: number | null; prezzo: number | null }): Esito<{ riga: RigaCatalogoEsp }>` — inserisce in `catalogo_articoli` (`fornitore_principale_id`, `prezzo_acquisto`, `lunghezza_default` = mm); codice esistente → `{ errore: 'Il codice X è già nel Magazzino con il fornitore Y' }`.
  - `prezzoCatalogoInox(id: string, prezzo: number | null): Esito<{ articolo: ArticoloInox }>` — aggiorna `catalogo_articoli.prezzo_acquisto` del codice della riga (solo righe con `fornitore_id`).
  - In `lib/inox/esp.ts`: `validaNuovoCodice(a) : string | null` (messaggio d'errore o null): codice e descrizione non vuoti, um tra le quattro, prezzo ≥ 0 o null, lunghezza > 0 se `BR`.
  - `aggiungiArticoloInox` accetta `codiceEsp` di qualsiasi fornitore (passa da `collegaCodiceInox`); la lunghezza barra del nuovo collegamento viene da `lunghezza_default` del catalogo se non c'è dalla descrizione.
- [ ] **Step 1:** test `validaNuovoCodice`: codice vuoto → messaggio; um `'KG'` → messaggio; `BR` senza lunghezza → messaggio; prezzo `-1` → messaggio; caso buono → `null`.
- [ ] **Step 2:** `npx vitest run lib/inox/esp` → FAIL.
- [ ] **Step 3:** implementa `validaNuovoCodice` e le action sopra.
- [ ] **Step 4:** `npx vitest run lib/inox` → PASS; `npx tsc --noEmit` senza errori nei file toccati.
- [ ] **Step 5:** commit `feat(inox): action per fornitori, codici nuovi e prezzo nel Magazzino`.

### Task 3: Finestra e tabelle

**Files:**
- Rename/Modify: `components/inox/archivio/CercaEsp.tsx` → `CercaArticolo.tsx`
- Modify: `components/inox/archivio/TabellaProfili.tsx`, `TabellaAccessori.tsx`, `TabellaVetri.tsx`, `comune.tsx`

**Interfaces:**
- Consumes: Task 2.
- Produces: `CercaArticolo({ aperto, titolo, testoIniziale?, soloBarraOMetro?, onChiudi, onScegli })` — tendina fornitore (default Edilsider), ricerca/elenco paginato, con fornitore non Edilsider pulsante "Nuovo codice" (form: codice, descrizione, unità, lunghezza barra se BR, prezzo); `soloBarraOMetro` limita le unità del form a BR/ML per i profili.
- [ ] **Step 1:** `CercaArticolo` come sopra; le tre tabelle: pulsante "Aggiungi / collega" (era "Cerca in ESP"), stesso `onScegli` di oggi.
- [ ] **Step 2:** `comune.tsx`: per righe con `fornitore_id` mostra `fornitore_nome · codice`, il prezzo del Magazzino modificabile (`CampoNumero` → `prezzoCatalogoInox`) e "non più nel Magazzino" se `fuori_catalogo`; "Togli codice" su queste righe toglie `fornitore_id` e `codice` (estendere `confermaCodiceInox(id, false)`).
- [ ] **Step 3:** `npm run lint` e `npx tsc --noEmit` puliti.
- [ ] **Step 4:** commit `feat(inox): scelta del fornitore nell'archivio inox`.

### Task 4: Verifica e rilascio
- [ ] `npm test`, `npm run lint`, `RESEND_API_KEY=x npm run build` tutti verdi.
- [ ] Prova sul DB vero con script temporaneo: crea codice nuovo per un fornitore di prova su una riga accessorio, collega, legge `caricaArchivio`-equivalente, cambia prezzo, verifica il costo; poi ripulisce.
- [ ] Merge su master, push, cancella il branch, verifica deploy Vercel, memoria + PRD.
