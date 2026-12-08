# Serie attivate e cartelle di accessori — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serie attivate e cartelle di accessori in Impostazioni rilievo; nell'editor della voce disegnata scelta serie a caselle e accessori filtrati dalle cartelle, anche senza rete.

**Architecture:** Tre tabelle Supabase con RLS per organizzazione; server actions in `actions/rilievo-serie.ts`; logica pura (raggruppa/filtra) in `lib/rilievo-serie.ts`; copia completa nel dispositivo (Dexie v15) aggiornata quando c'è rete; UI in Impostazioni e nell'editor.

**Tech Stack:** Next.js 16 App Router, Supabase, Dexie + dexie-react-hooks, shadcn/ui, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-serie-e-cartelle-accessori-design.md`

## Global Constraints
- Ogni action: `createClient()` + `getOrgId()`; letture elenco con `selectAll()` (`lib/supabase/paginate.ts`).
- Il sistema non aggiunge niente da solo: le cartelle filtrano solo la scelta.
- Formato voce invariato: `VoceGraficoDati.serie: number[]`, `accessoriAggiunti: AccessorioAggiunto[]`.
- Tablet: bersagli tocco ≥ 44px (`min-h-11`), nessuna funzione nascosta a schermo stretto.
- Testi UI in italiano; nessuna modifica al catalogo FP PRO né alla voce FP.
- Migrazioni: file in `supabase/migrations/`, applicate con `supabase db query --linked -f` (mai `db push`).
- `npm run lint` resta a zero; `npm test` verde.

## Review Focus
1. Voce con una serie poi disattivata in Impostazioni: la serie resta visibile nella voce e spegnibile (test in Task 1, `serieDaMostrare`).
2. Stesso accessorio in due cartelle di serie accese: compare in entrambe; aggiungendolo due volte la quantità sale (riuso `aggiungiAccessorio`) (test Task 1).
3. Tablet senza rete e senza copia locale: messaggio "apri una volta con la rete", resta il pulsante catalogo disabilitato (Task 5).
4. Ricerca con maiuscole/spazi ai lati: trova lo stesso (test Task 1).
5. Stesso codice aggiunto due volte nella stessa cartella: nessun errore rosso, resta una riga (unique + `upsert ignoreDuplicates`, Task 2).

---

### Task 1: Tipi, migrazione e logica pura

**Files:**
- Create: `supabase/migrations/20261208100000_rilievo_serie_cartelle.sql`
- Create: `types/rilievo-serie.ts`
- Create: `lib/rilievo-serie.ts`
- Test: `lib/rilievo-serie.test.ts`

**Interfaces — Produces:**
```ts
// types/rilievo-serie.ts
export interface SerieAttiva { id: string; serieFpId: number; ordine: number }
export interface VoceCartella { id: string; codice: string; serieAccessorio: string; descrizione: string | null; ordine: number }
export interface CartellaAccessori { id: string; serieFpId: number; nome: string; ordine: number; voci: VoceCartella[] }
export interface ElencoSerieAccessori { serie: SerieAttiva[]; cartelle: CartellaAccessori[] }
export interface SerieVisibile { fpId: number; nome: string; descrizione: string | null; attiva: boolean }
export interface GruppoAccessori { serieFpId: number; nomeSerie: string; cartelle: { id: string; nome: string; voci: VoceCartella[] }[] }
// lib/rilievo-serie.ts
export function serieDaMostrare(elenco: ElencoSerieAccessori, serieVoce: number[], nomi: Map<number, { nome: string; descrizione: string | null }>): SerieVisibile[]
export function accessoriPerSerie(elenco: ElencoSerieAccessori, serieAccese: number[], testo: string, nomi: Map<number, { nome: string; descrizione: string | null }>): GruppoAccessori[]
```

- [ ] **Step 1: Migrazione** — tre tabelle come nello spec (`rilievo_serie_attive`, `rilievo_cartelle_accessori`, `rilievo_cartelle_accessori_voci`), `organization_id default get_user_organization_id()`, unique `(organization_id, serie_fp_id)` e `(cartella_id, codice, serie_accessorio)`, FK cascade, RLS abilitata con policy select/insert/update/delete `organization_id = get_user_organization_id()`, indice su `rilievo_cartelle_accessori(organization_id, serie_fp_id)`.
- [ ] **Step 2: Test che falliscono** (`lib/rilievo-serie.test.ts`):
  - `serieDaMostrare`: attive in ordine di `ordine`, `attiva:true`; serie della voce non attiva in coda con `attiva:false`; nome mancante → `Serie 12`.
  - `accessoriPerSerie`: solo cartelle delle serie accese, gruppi nell'ordine delle serie attive (non attive in coda), cartelle per `ordine`, voci per `ordine`; stesso codice in due cartelle → presente in entrambe; testo `'  mAn '` trova codice/descrizione contenenti `man`; con testo le cartelle senza voci trovate spariscono, senza testo restano anche vuote; nessuna serie accesa → `[]`.
- [ ] **Step 3:** `npx vitest run lib/rilievo-serie.test.ts` → FAIL.
- [ ] **Step 4:** Implementare le due funzioni.
- [ ] **Step 5:** stesso comando → PASS. Applicare la migrazione: `npx supabase db query --linked -f supabase/migrations/20261208100000_rilievo_serie_cartelle.sql`.
- [ ] **Step 6:** Commit `feat(rilievo): tabelle e logica di serie attivate e cartelle accessori`.

### Task 2: Server actions

**Files:** Create `actions/rilievo-serie.ts`

**Interfaces — Produces** (tutte `Promise<T | { errore: string }>`):
```ts
leggiSerieAccessori(): Promise<ElencoSerieAccessori | { errore: string }>
attivaSerie(serieFpId: number): Promise<{ ok: true } | { errore: string }>          // ordine = max+1
disattivaSerie(serieFpId: number): Promise<{ ok: true } | { errore: string }>       // non tocca le cartelle
spostaSerie(serieFpId: number, verso: -1 | 1): Promise<{ ok: true } | { errore: string }>
creaCartella(serieFpId: number, nome: string): Promise<{ id: string } | { errore: string }>
rinominaCartella(id: string, nome: string): Promise<{ ok: true } | { errore: string }>
eliminaCartella(id: string): Promise<{ ok: true } | { errore: string }>
spostaCartella(id: string, verso: -1 | 1): Promise<{ ok: true } | { errore: string }>
aggiungiVoceCartella(cartellaId: string, a: { codice: string; descrizione: string | null; serie: string | null }): Promise<{ ok: true } | { errore: string }>
togliVoceCartella(id: string): Promise<{ ok: true } | { errore: string }>
```
- [ ] **Step 1:** Implementare con lo stile di `actions/rilievo-fp.ts` (`messaggio(e, ...)`, `selectAll`). Nome vuoto dopo trim → `{ errore: 'Scrivi il nome della cartella' }`. `aggiungiVoceCartella` usa `upsert(..., { onConflict: 'cartella_id,codice,serie_accessorio', ignoreDuplicates: true })`, `serie_accessorio = a.serie ?? ''`. Spostamenti: scambio di `ordine` col vicino.
- [ ] **Step 2:** `npx tsc --noEmit` senza errori nel file; `npm run lint` zero.
- [ ] **Step 3:** Commit `feat(rilievo): azioni per serie attivate e cartelle accessori`.

### Task 3: Copia nel dispositivo

**Files:** Modify `lib/db.ts` (versione 15), Modify `hooks/useCatalogoLocale.ts`, Create `hooks/useSerieAccessori.ts`

**Interfaces — Produces:**
```ts
// lib/db.ts
serieAccessori!: EntityTable<{ chiave: 'tutto'; dati: ElencoSerieAccessori; aggiornatoAt: string }, 'chiave'>
// this.version(15).stores({ serieAccessori: 'chiave' })
// hooks/useSerieAccessori.ts
export function useSerieAccessori(): { elenco: ElencoSerieAccessori | null; ricarica: () => Promise<void> }
```
- [ ] **Step 1:** `useSerieAccessori` legge la copia con `useLiveQuery`; al montaggio, se online, `leggiSerieAccessori()` e `put` della copia; `ricarica()` fa lo stesso (usato dopo ogni modifica in Impostazioni). `elenco` è `null` solo se non c'è copia.
- [ ] **Step 2:** In `useCatalogoLocale` dopo i nomi brevi, stessa lettura e `put` (aggiornamento catalogo = anche cartelle).
- [ ] **Step 3:** lint + tsc puliti. Commit `feat(rilievo): cartelle accessori anche senza rete`.

### Task 4: Impostazioni → "Serie e accessori"

**Files:** Modify `components/rilievo/ImpostazioniRilievo.tsx` (terza scheda `'serie'`), Create `components/rilievo/SerieAccessoriImpostazioni.tsx`

**Interfaces — Consumes:** Task 2 actions, `useSerieAccessori`, `catalogoUfficio()` (elenco serie FP con nome), `getSerieAccessoriFp` + `DialogAccessorioFp` (ricerca accessori).
- [ ] **Step 1:** Tre colonne `md:grid-cols-3` (serie attive | cartelle della serie scelta | accessori della cartella scelta); sotto `md` una colonna alla volta con `PulsanteIndietro`-style freccia. Serie: righe grandi con frecce su/giù e "Disattiva"; "Attiva serie" apre Dialog con ricerca su tutte le serie FP non ancora attive. Cartelle: "Nuova cartella" (input nome), rinomina, frecce, elimina con `confirm` che dice quanti accessori contiene. Accessori: elenco codice+descrizione, cestino; "Aggiungi accessorio" (disabilitato offline) apre `DialogAccessorioFp`, che resta aperto per aggiungerne più. Dopo ogni azione riuscita `ricarica()`; errore → `toast.error`.
- [ ] **Step 2:** lint + tsc. Prova nel browser (dev o pagina temporanea) a 1024×768 e 390×844: attiva serie, crea cartella, aggiungi 2 accessori, stesso codice due volte → una riga.
- [ ] **Step 3:** Commit `feat(rilievo): impostazioni serie e cartelle accessori`.

### Task 5: Editor — pulsante Serie e accessori dalle cartelle

**Files:** Create `components/rilievo-grafico/DialogSerie.tsx`, Create `components/rilievo-grafico/DialogAccessoriCartelle.tsx`; Modify `EditorVoceDisegnata.tsx` (pulsante nella barra schede), `PannelloProfili.tsx` (togliere blocco "Serie del serramento" e `cercaSerie`; con zero serie il messaggio dice "Tocca Serie in alto"), `PannelloFinitura.tsx`, `components/rilievo-fp/AccessoriAggiunti.tsx`.

**Interfaces — Consumes:** `serieDaMostrare`, `accessoriPerSerie`, `useSerieAccessori`, `db.fpSerie` (nomi offline), `aggiungiAccessorio`.
- `DialogSerie({ aperto, onChiudi, serie: number[], onCambia: (serie: number[]) => void })`: caselle `min-h-14` a griglia 2–3 colonne, accesa = bordo/sfondo primario con spunta; non attive marcate "non più attiva"; nessuna serie attiva → testo + link `/rilievo/impostazioni`.
- Pulsante nella barra: `Serie: S70, S90` (o "Scegli serie"), visibile in tutte le schede, aggiorna `grafico.serie` passando dallo stesso salvataggio delle altre modifiche del disegno (non dalla storia Annulla).
- `AccessoriAggiunti` riceve prop opzionale `serieAccese?: number[]`: se presente e ci sono gruppi, "Aggiungi accessorio" è sempre attivo e apre `DialogAccessoriCartelle` (ricerca testo, serie > cartella > righe grandi, tocco = aggiungi + toast, resta aperto; in fondo "Cerca in tutto il catalogo", disabilitato offline, apre `DialogAccessorioFp`). Senza serie accese o senza cartelle: comportamento di oggi. Senza copia locale e offline: testo "Apri una volta con la rete per avere le cartelle nel tablet". La voce FP non passa la prop → invariata.
- [ ] **Step 1:** Implementare.
- [ ] **Step 2:** lint + tsc + `npm test`.
- [ ] **Step 3:** Prova nel browser a 1024×768 (tablet) e 390×844: accendi due serie, profili filtrati, accessori raggruppati, ricerca, aggiunta doppia = quantità 2, offline (CDP `Network.emulateNetworkConditions offline`) gli accessori delle cartelle restano.
- [ ] **Step 4:** Commit `feat(rilievo): scelta serie a caselle e accessori dalle cartelle`.

### Task 6: Verifica finale
- [ ] `npm test`, `npm run lint`, `npm run build` (con `RESEND_API_KEY` fittizia se manca) tutti puliti.
- [ ] Aggiornare memoria `project_rilievo_grafico.md` e PRD.
