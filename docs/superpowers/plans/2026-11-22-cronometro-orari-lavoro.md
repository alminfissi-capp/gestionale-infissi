# Cronometro dentro gli orari di lavoro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il cronometro delle attività conta solo le ore di lavoro (finestre giornaliere con pausa pranzo, giorni chiusi esclusi), chiude da solo l'attività alla chiusura e riavvia il giorno successivo della catena all'apertura.

**Architecture:** Postgres calcola i secondi come intersezione fra la sessione e le finestre di lavoro in ora `Europe/Rome` (`secondi_lavorativi`), usata da `set_stato_attivita` e da un giro pg_cron ogni 5 minuti (`cronometro_giro`) che fa solo le transizioni. Il browser usa la stessa regola, scritta come funzione pura in `lib/`, per il numero che sale a schermo.

**Tech Stack:** Next.js 16, Supabase Postgres (plpgsql, pg_cron), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-22-cronometro-orari-lavoro-design.md`

## Global Constraints
- Fuso: sempre `Europe/Rome` (ora legale compresa), mai l'orologio del browser per scrivere durate.
- Pausa di default: `13:00`–`14:00`; orari attuali dell'org: lun–ven 08:00–18:00, sab 08:00–13:00, dom chiuso.
- Alla chiusura automatica lo stato diventa `completato`; il riavvio solo se alle 18 l'attività era `in_corso`.
- Il riavvio imposta `avviato_at` all'istante esatto dell'apertura del giorno, non all'ora del giro.
- Ogni cambio di stato manuale azzera `avvio_automatico`.
- Le ore storiche non si toccano.
- Commenti e testi in italiano, come il resto del codice.

## Review Focus
1. **Play premuto dopo la chiusura (es. 19:00) o in un giorno chiuso:** la sessione vale 0 secondi; il giro la riporta a `programmato` (non `completato`) e non riavvia niente. → test SQL in Task 3.
2. **Play prima dell'apertura (07:50):** conta dalle 08:00. → test TS in Task 2 + SQL in Task 3.
3. **Sessione che attraversa la pausa:** 12:30→14:30 = 3600 s. → Task 2 e Task 3.
4. **Giorno successivo della catena chiuso (festivo) o catena finita:** si marca il primo evento successivo `programmato` della catena per data; se non c'è, niente. Se il suo giorno è chiuso, il giro non lo avvia e il flag resta (si avvia se l'evento viene spostato su un giorno aperto). → Task 3.
5. **Cambio ora legale (ultima domenica di ottobre/marzo):** le finestre si costruiscono con `(data + ora) AT TIME ZONE 'Europe/Rome'`, non con offset fissi. → test TS in Task 2 su 2026-10-26 (lunedì dopo il cambio).

---

### Task 1: Pausa pranzo negli orari di lavoro

**Files:**
- Modify: `types/calendario.ts` (`OrarioGiorno`, `ORARI_LAVORO_DEFAULT`)
- Modify: `lib/calendario.ts` (spostare qui `normalizzaOrari` da `actions/calendario.ts:38`, esportata)
- Modify: `actions/calendario.ts` (importa `normalizzaOrari` da lib)
- Modify: `components/impostazioni/FormOrariLavoro.tsx`
- Test: `lib/calendario.test.ts`

**Interfaces:**
- Produces: `OrarioGiorno = { aperto: boolean; apertura: string; chiusura: string; pausa_inizio: string | null; pausa_fine: string | null }`; `normalizzaOrari(grezzo: unknown): OrariLavoro` in `lib/calendario.ts`.

- [ ] **Step 1: test** `normalizzaOrari`:
  - giorno salvato senza chiavi pausa → `pausa_inizio: null, pausa_fine: null`
  - pausa valida dentro apertura–chiusura (`13:00`/`14:00` su 08:00–18:00) → conservata
  - pausa invertita (`14:00`/`13:00`) o fuori dall'orario (`19:00`/`20:00`) → entrambe `null`
  - default: `ORARI_LAVORO_DEFAULT[0].pausa_inizio === '13:00'`, `pausa_fine === '14:00'`
- [ ] **Step 2:** `npx vitest run lib/calendario.test.ts` → FAIL
- [ ] **Step 3:** implementare; nel form, per i giorni aperti, due `Input type="time"` "Pausa" con un interruttore "pausa pranzo" (spento = null). Validazione nel submit: se presente, `apertura < pausa_inizio < pausa_fine < chiusura`, altrimenti `toast.error('La pausa deve stare dentro l’orario di lavoro')`.
- [ ] **Step 4:** test → PASS; `npm run lint` pulito
- [ ] **Step 5:** commit `feat(calendario): pausa pranzo negli orari di lavoro`

### Task 2: Regola delle finestre lato browser

**Files:**
- Create: `lib/cronometro.ts`
- Test: `lib/cronometro.test.ts`

**Interfaces:**
- Consumes: `statoGiorno`, `aggiungiGiorni` da `lib/calendario.ts`; `OrarioGiorno` del Task 1.
- Produces:
  - `istanteRoma(data: string, ora: string): number` — ms epoch dell'ora locale italiana (via `Intl.DateTimeFormat` con `timeZone: 'Europe/Rome'` per ricavare l'offset).
  - `dataRoma(ms: number): string` — 'YYYY-MM-DD' locale italiana.
  - `finestreGiorno(data: string, orari: OrariLavoro, chiusure: Chiusura[]): { inizio: number; fine: number }[]` — 0 finestre se chiuso, 1 senza pausa, 2 con pausa.
  - `secondiLavorativi(daMs: number, aMs: number, orari: OrariLavoro, chiusure: Chiusura[]): number` — somma intera delle intersezioni, giorno per giorno da `dataRoma(daMs)` a `dataRoma(aMs)`.

- [ ] **Step 1: test** (orari = lun–ven 08–18 pausa 13–14, sab 08–13 senza pausa, dom chiuso):
  - lun 2026-11-23 07:50 → 10:00 = 7200
  - lun 12:30 → 14:30 = 3600
  - lun 08:00 → mar 08:00 = 9×3600 = 32400
  - lun 19:00 → 20:00 = 0
  - dom 2026-11-22 09:00 → 11:00 = 0
  - chiusura non ricorrente sul 2026-11-23 → 08:00–18:00 = 0
  - 2026-10-26 (ora solare) 08:00 → 18:00 = 32400
  - `aMs <= daMs` → 0
- [ ] **Step 2:** `npx vitest run lib/cronometro.test.ts` → FAIL
- [ ] **Step 3:** implementare
- [ ] **Step 4:** PASS
- [ ] **Step 5:** commit `feat(cronometro): regola delle ore di lavoro`

### Task 3: Postgres — conteggio, chiusura alle 18, riavvio alle 8

**Files:**
- Create: `supabase/migrations/20261122100000_cronometro_orari_lavoro.sql`

**Interfaces:**
- Produces (SQL, schema public):
  - `finestre_giorno(p_org uuid, p_data date) RETURNS TABLE(inizio timestamptz, fine timestamptz)` — legge `settings.orari_lavoro` (elemento `isodow-1`) e `chiusure` (ricorrenti per giorno-mese, anche a cavallo di capodanno, come `chiusuraCopre`); orari con `(p_data + ora::time) AT TIME ZONE 'Europe/Rome'`.
  - `secondi_lavorativi(p_org uuid, p_da timestamptz, p_a timestamptz) RETURNS integer`
  - `fine_giornata_lavorativa(p_org uuid, p_ts timestamptz) RETURNS timestamptz` — fine dell'ultima finestra del giorno locale di `p_ts`; se il giorno è chiuso o `p_ts` è già oltre, restituisce `p_ts`.
  - colonna `eventi_calendario.avvio_automatico boolean NOT NULL DEFAULT false`
  - `set_stato_attivita` riscritta: secondi = `secondi_lavorativi(org, avviato_at, least(now(), fine_giornata_lavorativa(org, avviato_at)))`; azzera `avvio_automatico`. Firma e RETURNS invariati.
  - `cronometro_giro() RETURNS void`, SECURITY DEFINER, `revoke all ... from public, anon, authenticated`.
  - `cron.schedule('cronometro-giro', '*/5 * * * *', 'select public.cronometro_giro()')`.

- [ ] **Step 1:** migrazione, prima parte: backfill `settings.orari_lavoro` aggiungendo `pausa_inizio:'13:00', pausa_fine:'14:00'` ai giorni aperti con chiusura > 14:00 (gli altri `null`), e DEFAULT della colonna aggiornato uguale.
- [ ] **Step 2:** funzioni `finestre_giorno`, `secondi_lavorativi`, `fine_giornata_lavorativa`, colonna, nuova `set_stato_attivita`.
- [ ] **Step 3:** `cronometro_giro`, in quest'ordine:
  1. per ogni evento `in_corso` con `avviato_at` e `now() >= fine_giornata_lavorativa(org, avviato_at)`:
     - se `fine_giornata_lavorativa(org, avviato_at) = avviato_at` (partito fuori orario) → `stato='programmato'`, `avviato_at=null`, niente riavvio;
     - altrimenti `secondi_lavorati += secondi_lavorativi(org, avviato_at, fine)`, `avviato_at=null`, `stato='completato'`; se `catena_id` non null, al primo evento della stessa catena con `data > questa data`, `stato='programmato'`, ordinato per data → `avvio_automatico=true`.
  2. per ogni evento con `avvio_automatico` e `data <= (now() AT TIME ZONE 'Europe/Rome')::date` che abbia almeno una finestra in `finestre_giorno(org, data)` con `inizio <= now()` → `stato='in_corso'`, `avviato_at = min(inizio)` delle finestre di quel giorno, `avvio_automatico=false`.
- [ ] **Step 4:** applicare con `apply_migration` e verificare con `execute_sql` (solo SELECT, l'org reale):
  - `secondi_lavorativi(org, '2026-11-23 07:50+01', '2026-11-23 10:00+01')` = 7200
  - `... '2026-11-23 12:30+01' → '2026-11-23 14:30+01'` = 3600
  - `... '2026-11-23 08:00+01' → '2026-11-24 08:00+01'` = 32400
  - `... '2026-11-23 19:00+01' → '2026-11-23 20:00+01'` = 0
  - `... '2026-12-08 08:00+01' → '2026-12-08 18:00+01'` = 0 (Immacolata, ricorrente)
  - `fine_giornata_lavorativa(org, '2026-11-28 09:00+01')` = `2026-11-28 13:00+01` (sabato)
  - `select * from cron.job where jobname='cronometro-giro'` → 1 riga
- [ ] **Step 5:** commit `feat(cronometro): conta solo le ore di lavoro, chiude alle 18 e riparte alle 8`

### Task 4: Cronometro a schermo

**Files:**
- Modify: `hooks/useAttivitaCommessa.ts` (carica anche `getOrariLavoro()` e `getChiusure()`, li espone come `orari` e `chiusure`)
- Modify: `components/produzione/AttivitaCommessa.tsx:38-43` (`secondiLavorati` usa `secondiLavorativi` del Task 2 fino a `min(ora, fine giornata)`)
- Modify: `types/calendario.ts` (`EventoCalendario.avvio_automatico: boolean`)

**Interfaces:**
- Consumes: `secondiLavorativi`, `finestreGiorno` (Task 2); `getOrariLavoro`, `getChiusure` (esistenti).

- [ ] **Step 1:** implementare; il numero si ferma in pausa e dopo la chiusura; un evento con `avvio_automatico` mostra accanto al badge "Riparte alle HH:MM" (apertura del suo giorno).
- [ ] **Step 2:** `npx vitest run` tutto verde, `npm run lint` pulito, `npm run build` ok (con `RESEND_API_KEY` fittizia se manca).
- [ ] **Step 3:** commit `feat(produzione): il cronometro a schermo segue gli orari di lavoro`

### Task 5: Chiusura

- [ ] merge in master, push, verifica deploy Vercel; cancellare il branch (locale e remoto).
- [ ] aggiornare la memoria `project_calendario_digitale.md` (punto 11: finestre, giro ogni 5 minuti, `avvio_automatico`) e il PRD.
