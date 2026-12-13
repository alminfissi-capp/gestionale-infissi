# Estratto scadenze PDF ed Excel — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dalla vista Scadenze, un estratto filtrato (periodo, tipologie, stato) stampabile A4 orizzontale e esportabile in Excel, con miniature degli allegati e fatture collegate col loro stato.

**Architecture:** Logica pura in `lib/estratto-scadenze.ts` (filtri dall'URL, filtro, ordinamento, totali, testo fatture); una lettura server `getEstrattoScadenze` in `actions/estratto-scadenze.ts`; pagina `app/(print)/scadenze/estratto/page.tsx`; route `app/api/scadenze/estratto/route.ts` con `exceljs` + `sharp`; finestra filtri `components/commesse/DialogEstrattoScadenze.tsx` aperta da `ScadenzeView`.

**Tech Stack:** Next.js 16, Supabase, exceljs (nuova), sharp, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-estratto-scadenze-design.md`

## Global Constraints

- `requireAccesso('commesse')` su pagina, route e lettura; ogni query filtra `organization_id`; letture con `selectAll`.
- Le annullate (se incluse) si mostrano ma non entrano nei totali; da programmare solo se richieste.
- Periodo sulla `data_scadenza`, date incluse.
- Un allegato illeggibile = cella vuota, mai un errore dell'estratto.
- Lint a zero, testi italiani, pulsanti `h-11`.

## Review Focus

1. Filtri dall'URL sbagliati o vuoti (`cat=pippo`, `dal` dopo `al`, date non valide): valori di ripiego sensati, mai crash (test Task 1).
2. Annullate incluse: visibili con stato «annullata», fuori dai totali (test Task 1).
3. Scadenza collegata a una nota di credito o a una fattura senza rate: stato fattura corretto (`statoPagamento` con rate vuote = da pagare), quota col segno giusto (test Task 1).
4. 500+ scadenze con allegati: Excel generato senza superare il tempo della funzione (immagini ridotte in parallelo limitato, `maxDuration`).
5. Allegato HEIC o immagine non leggibile da sharp: riga senza miniatura, estratto completo.

---

### Task 1: Logica pura

**Files:** Create `lib/estratto-scadenze.ts`, `lib/estratto-scadenze.test.ts`

**Interfaces — Produces:**
- `type FiltriEstratto = { dal: string; al: string; categorie: CategoriaScadenza[]; stato: 'tutte' | 'da_pagare' | 'pagate'; annullate: boolean; daProgrammare: boolean }`
- `leggiFiltri(p: Record<string, string | string[] | undefined>, oggi: string): FiltriEstratto` — ripiego: anno di `oggi`, tutte le categorie, `tutte`; `dal > al` → scambiate.
- `filtriInUrl(f: FiltriEstratto): string` (querystring senza `?`).
- `type FatturaEstratto = { tipo: TipoFatturaFornitore; numero: string | null; data: string; quota: number; stato: StatoPagamento | null }` (stato null = fattura non più presente)
- `type RigaEstratto = { id; data: string | null; fornitore; descrizione; rata: string | null; categoria: CategoriaScadenza; conto: string | null; importo: number; stato: 'pagata' | 'da_pagare' | 'annullata'; fatture: FatturaEstratto[]; allegato: string | null /* path */ }`
- `selezionaRighe(righe: RigaEstratto[], f: FiltriEstratto): RigaEstratto[]` — filtro + ordine (data, senza data in fondo, poi fornitore).
- `totaliEstratto(righe): { perCategoria: { categoria; pagato; daPagare; totale; n }[]; pagato; daPagare; totale }` — annullate escluse.
- `testoFattura(f: FatturaEstratto): string` — es. `Fatt. 45 del 02/02/2026 · 1.200,00 € · pagata`; nota di credito `N.C.`.
- `ETICHETTA_CATEGORIA`, `ETICHETTA_STATO_RIGA`, `nomeFileEstratto(f)` → `Estratto scadenze dal 01.01.26 al 31.12.26`.

- [ ] Test che falliscono (filtri di ripiego e scambio, filtro per categoria/stato/periodo/annullate/da programmare, ordinamento, totali senza annullate, testoFattura fattura/N.C./stato null, nome file); `npx vitest run lib/estratto-scadenze` → FAIL; implementare → PASS; commit `feat(scadenze): logica dell'estratto`.

### Task 2: Lettura server

**Files:** Create `actions/estratto-scadenze.ts`

- `getEstrattoScadenze(f: FiltriEstratto): Promise<{ righe: RigaEstratto[]; totali; aziendaLogo... }>` — query scadenze (periodo o `data_scadenza is null` se richiesto, categorie, `conti_correnti(nome)`), collegamenti `scadenze_fatture` per gli id trovati (a blocchi da 200), `fatture_fornitori` + `fatture_fornitori_rate` per i `fic_id`, stato con `statoPagamento(rate, oggiRoma())`; poi `selezionaRighe`.
- `urlAllegati(paths: string[]): Promise<Record<string, string>>` — URL firmati 1 h (`createSignedUrls`, bucket `commesse-docs`).
- [ ] tsc/eslint puliti; commit `feat(scadenze): lettura dell'estratto`.

### Task 3: Pagina di stampa A4 orizzontale

**Files:** Create `app/(print)/scadenze/estratto/page.tsx`, `components/commesse/EstrattoScadenzeStampa.tsx`

- [ ] Intestazione (logo/azienda come `SchedaScadenzaStampa`), filtri usati, tabella (righe non spezzate, intestazione ripetuta), miniature ~2,5 cm cliccabili, totali; `@page { size: A4 landscape }`; pulsante Stampa visibile solo a schermo. tsc/eslint; commit `feat(scadenze): stampa dell'estratto`.

### Task 4: Excel

**Files:** `npm i exceljs`; Create `app/api/scadenze/estratto/route.ts`, `lib/estratto-scadenze-excel.ts`

- `creaExcelEstratto(righe, totali, filtri, miniature: Record<string, Buffer>): Promise<Buffer>` — colonne, importi numerici formato `#,##0.00 €`, date vere, fatture con a capo, immagine nella riga (altezza riga ~60 px), totali.
- Route: `requireAccesso('commesse')`, `leggiFiltri`, `getEstrattoScadenze`, scarica allegati 6 alla volta e riduce con sharp (larghezza 160 px, JPEG), errori ignorati; `maxDuration = 120`; risposta `.xlsx` con nome file.
- [ ] Test in `lib/estratto-scadenze-excel.test.ts`: con due righe (una con immagine 1×1 PNG, una annullata) il file si rilegge con exceljs, ha le intestazioni, l'importo è numero, c'è 1 immagine, i totali escludono l'annullata. RED→GREEN; commit `feat(scadenze): esportazione Excel dell'estratto`.

### Task 5: Finestra filtri

**Files:** Create `components/commesse/DialogEstrattoScadenze.tsx`; Modify `components/commesse/ScadenzeView.tsx` (pulsante «Estratto»)

- [ ] Periodo (proposto l'anno del blocco), caselle tipologie (almeno una), stato, annullate, da programmare; «Stampa PDF» apre `/scadenze/estratto?…` in nuova scheda; «Esporta Excel» scarica `/api/scadenze/estratto?…`. tsc/eslint; commit `feat(scadenze): finestra dell'estratto`.

### Task 6: Verifica

- [ ] `npm test`, `npm run lint`, `RESEND_API_KEY=x npm run build`; memoria e PRD.
