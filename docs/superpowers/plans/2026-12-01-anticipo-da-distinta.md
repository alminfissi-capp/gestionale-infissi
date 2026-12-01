# Anticipo fattura dalla distinta PDF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** caricare la distinta Sicilbanca nel dialog Anticipo per riempirne i campi, allegarla all'anticipo e poterla sempre aprire e stampare, anche da rimborsato.

**Architecture:** testo del PDF letto nel browser (`lib/pdfText.ts`) → parser puro `lib/distinta-anticipo.ts` → il dialog riempie i campi. Il PDF va dal browser su Storage `commesse-docs` sotto `{orgId}/anticipi/{anticipoId}/{ts}.pdf` (le policy del bucket vogliono l'orgId come prima cartella); il percorso sta in `anticipi_fattura.distinta_path`.

**Tech Stack:** Next.js 16, Supabase (Postgres + Storage), pdfjs-dist, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-anticipo-da-distinta-design.md`

## Global Constraints
- Riferimento nel formato `Fatt. 110/2026 del 27/10/2026`.
- Su un anticipo gia' salvato la distinta si allega soltanto: nessun campo riscritto (proroghe).
- Niente salvataggio automatico; niente calcolo dell'80%.
- Spuntare "rimborsato" non tocca il file; eliminare l'anticipo cancella anche il file.
- Migrazione applicata con `supabase db query --linked -f` (mai `db push`).

## Review Focus
- PDF non Sicilbanca / non leggibile → messaggio "Non sembra una distinta di anticipo fatture" e nessun campo toccato (test nel Task 1).
- Importi con punto delle migliaia (`10.224,82`) → numero 10224.82 (test nel Task 1).
- Distinta con piu' fatture → tutte lette, ognuna con la sua scadenza (test nel Task 1).
- Caricamento del file fallito dopo il salvataggio dell'anticipo → l'anticipo resta salvato, toast d'errore che invita a riallegare dal dialog (Task 3, verificato a mano).
- Riga rimborsata con distinta → icona presente e funzionante (Task 4, verificato a mano).

---

### Task 1: Parser della distinta

**Files:**
- Create: `lib/distinta-anticipo.ts`, `lib/distinta-anticipo.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FatturaDistinta = { numero: string; data: string /* YYYY-MM-DD */; anno: number
    cliente: string; importoAnticipato: number; importoFattura: number; scadenza: string }
  export type Distinta = { dataOperazione: string | null; contoAddebito: string | null /* es. '22/001021388' */
    fatture: FatturaDistinta[] }
  export function leggiDistinta(testo: string): Distinta | null   // null se non e' una distinta
  export function riferimentoFattura(f: FatturaDistinta): string    // 'Fatt. 110/2026 del 27/10/2026'
  export function lineaPerConto<L extends { id: string; nome: string }>(linee: L[], conto: string | null): L | null
  ```

- [ ] **Step 1:** ricavare il testo reale della distinta di prova (`C:\Users\almin\Downloads\Distinta_PF61909_28_10_26_1docu.pdf`) con lo stesso algoritmo di `estraiTestoPdf` (pdfjs legacy in uno script nello scratchpad) e incollarlo come costante nel test.
- [ ] **Step 2: test** `leggiDistinta(TESTO)` →
  `fatture: [{ numero:'110', data:'2026-10-27', anno:2026, cliente:'Pillitteri Davide', importoAnticipato:6704.8, importoFattura:10224.82, scadenza:'2027-01-27' }]`, `dataOperazione:'2026-10-28'`, `contoAddebito:'22/001021388'`;
  `riferimentoFattura(...)` = `'Fatt. 110/2026 del 27/10/2026'`;
  `lineaPerConto([{id:'a',nome:'SICILBANCA (1388)'},{id:'b',nome:'Altra'}], '22/001021388')?.id` = `'a'`, con conto ignoto → `null`;
  testo qualsiasi (`'Fattura n. 5 del ...'`) → `null`;
  due blocchi fattura nello stesso testo (fixture costruita duplicando il blocco con numero 111, scadenza 28.02.2027) → due fatture.
- [ ] **Step 3:** `npx vitest run lib/distinta-anticipo.test.ts` → FAIL.
- [ ] **Step 4:** implementare. Riconoscimento: il testo contiene `ANTICIPO` e `Fatture SBF`/`Importo ant.`; riga fattura = `<n. effetto> N <perc> E <ant> E <fatt> <gg.mm.aaaa>` seguita da cliente e `N.FATT. <num> <gg.mm.aaaa>`; conto addebito = conto della riga con `ANTICIPO S.B.F.` e segno `D`; data operazione da `Operazione al gg.mm.aaaa`. Importi italiani → number. Lavorare su testo con spazi normalizzati.
- [ ] **Step 5:** vitest → PASS. **Commit** `feat(fidi): lettura della distinta di anticipo fatture`.

### Task 2: Colonna, allegato e actions

**Files:**
- Create: `supabase/migrations/20261201100000_anticipi_distinta.sql` (`ALTER TABLE anticipi_fattura ADD COLUMN IF NOT EXISTS distinta_path text;`)
- Modify: `types/commessa.ts` (`AnticipoFattura.distinta_path: string | null`), `actions/banche.ts`
- Create: `lib/distinta-upload.ts`

**Interfaces:**
- Produces (in `actions/banche.ts`):
  `setDistintaAnticipo(id: string, path: string): Promise<void>` — salva il percorso e rimuove dallo Storage il file precedente se diverso;
  `getDistintaSignedUrl(id: string): Promise<string | null>` — URL firmato 1h, filtrando per org;
  `getCommessePerFattura(numero: string, anno: number): Promise<string[]>` — `fatture_emesse` (tipo fattura, numero, anno di `data`) → `commesse_fatture.commessa_id`;
  `deleteAnticipo` rimuove anche il file della distinta.
- Produces (in `lib/distinta-upload.ts`, client):
  `caricaDistinta(file: File, anticipoId: string): Promise<string>` — percorso `${orgId}/anticipi/${anticipoId}/${Date.now()}.pdf`, upload dal browser (`createClient` + `getOrgIdPerUpload`), file letto con `arrayBuffer()` (iOS), max 20 MB, lancia `Error` con messaggio in italiano.

- [ ] **Step 1:** applicare la migrazione con `npx supabase db query --linked -f supabase/migrations/20261201100000_anticipi_distinta.sql`; verificare con una select che la colonna esista.
- [ ] **Step 2:** implementare tipi, actions e `caricaDistinta`; `npx tsc --noEmit -p .` pulito.
- [ ] **Step 3: Commit** `feat(fidi): distinta allegata all'anticipo`.

### Task 3: Dialog Anticipo

**Files:**
- Modify: `components/commesse/DialogAnticipo.tsx`

**Interfaces:** consuma Task 1 e 2; `estraiTestoPdf(url)` da `lib/pdfText.ts` (su `URL.createObjectURL(file)`).

- [ ] **Step 1:** pulsante **"Carica distinta PDF"** (input file `accept="application/pdf"`, `sr-only` dentro un contenitore `relative`).
  - Anticipo nuovo: legge, se piu' fatture mostra un piccolo elenco per sceglierne una, poi riempie linea (`lineaPerConto`, se null lascia la scelta), riferimento (descrizione, modo "A commesse" se `getCommessePerFattura` trova commesse, altrimenti "Libero" con il riferimento), importo, erogato il (`dataOperazione`), scadenza, commesse.
  - Anticipo esistente: nessun campo toccato, il file viene solo tenuto per l'allegato.
  - Testo non riconosciuto → `toast.error('Non sembra una distinta di anticipo fatture')`.
  - Se fra gli anticipi esistenti (prop gia' disponibile o nuova prop `riferimentiEsistenti: string[]`) c'e' lo stesso riferimento → avviso giallo "Questa fattura risulta gia' anticipata", senza blocco.
- [ ] **Step 2:** al Salva: crea/aggiorna l'anticipo come oggi, poi se c'e' un file `caricaDistinta` + `setDistintaAnticipo`; errore sull'allegato → `toast.error('Anticipo salvato, ma la distinta non e\' stata allegata: riprova dal dialog')`.
- [ ] **Step 3:** se l'anticipo ha gia' `distinta_path`, riga "Distinta allegata" con **Vedi** (apre il visualizzatore del Task 4) e possibilita' di sostituirla.
- [ ] **Step 4:** tsc + `npx eslint` sul file pulito. **Commit** `feat(fidi): anticipo compilato dalla distinta`.

### Task 4: Distinta sempre visibile e stampabile

**Files:**
- Create: `components/commesse/VisualizzatoreDistinta.tsx`
- Modify: `components/commesse/BloccoFidi.tsx`

**Interfaces:**
- Produces: `VisualizzatoreDistinta({ anticipoId, nome, onClose }: { anticipoId: string | null; nome: string; onClose: () => void })` — prende l'URL con `getDistintaSignedUrl`, scarica il PDF come blob, lo mostra in un iframe da object URL; pulsanti **Stampa** (`iframe.contentWindow.print()`, su errore o su telefono `window.open(objectUrl)`) e **Scarica** (link `download`). Revoca l'object URL alla chiusura.

- [ ] **Step 1:** implementare il visualizzatore (Dialog `wide` come `DialogVisualizzatore`).
- [ ] **Step 2:** in `BloccoFidi` icona `FileText` "Distinta" su ogni riga con `distinta_path`, sia aperta sia fra i Rimborsati (la riga rimborsata non deve restare barrata sull'icona: `no-underline`/fuori dal `line-through`).
- [ ] **Step 3:** tsc + eslint puliti; `npm run build` con chiave Resend fittizia se serve. **Commit** `feat(fidi): distinta sempre apribile e stampabile`.
- [ ] **Step 4:** verifica a mano su produzione dopo il push: caricare la distinta di prova su un anticipo nuovo, controllare i campi, salvare, aprire e stampare; spuntare rimborsato e riaprirla dai Rimborsati.
