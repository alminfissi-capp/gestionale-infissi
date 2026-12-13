# Lettore prezzi ESP sui PC dell'ufficio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** i prezzi ESP si leggono da un programma sui PC dell'ufficio tramite una coda nel database, al posto di `esp-backend` su Vercel che Edilsider non lascia più entrare.

**Architecture:** tabelle `esp_lettori` / `esp_richieste` + 3 funzioni SQL a token per il PC; `chiediPrezzoEsp` lato server di WinStudio inserisce e attende; programma `lettore-esp/` (Node + playwright-core + Edge) con il codice di lettura di `ESP-Backend/scraper.js`; cartella installabile per PC.

**Tech Stack:** Next.js 16 server actions/route, Supabase (SQL, RLS, SECURITY DEFINER), Vitest, Node 24 type stripping, playwright-core, PowerShell 5.1.

**Spec:** docs/superpowers/specs/2026-12-13-lettore-esp-pc-design.md

## Global Constraints
- Organizzazione unica: `00000000-0000-0000-0000-000000000001` (come il ponte).
- Lettore: segnale ogni 30 s; chiede ogni 1,5 s; WinStudio considera spento un lettore senza segnale da 2 min; la riserva prende solo se nessun lettore di priorità migliore ha segnale negli ultimi 90 s; attesa massima di WinStudio 90 s; `in_corso` da più di 3 min → `errore`; richieste chiuse cancellate dopo 7 giorni.
- La cartella da copiare non contiene `SUPABASE_SERVICE_ROLE_KEY`; il token del PC si salva solo come sha256 nel DB.
- Nessun cambio alle regole di lettura dello scraper (selettori, attese, reparto 3 con `solocod`, suffissi `_PVC`/`_ALU`).
- Migrazioni: `supabase db query --linked -f <file>` (mai `db push`).

## Review Focus
1. Due lettori accesi insieme: una richiesta presa da uno solo; la riserva resta ferma finché il principale dà segnale.
2. PC spento a metà lettura: la richiesta non resta «in corso» per sempre e WinStudio non aspetta oltre 90 s.
3. Token sbagliato o vuoto alle funzioni SQL: nessun dato letto o scritto, nessun errore che riveli dati.
4. Edilsider butta fuori la sessione (scadenza ASP 25 min): il lettore rifà il login da solo senza riavvio.
5. Installazione su PC senza Node né nulla: `Installa.cmd` funziona da sola; reinstallazione sopra una vecchia non duplica l'avvio automatico.

---

### Task 1: Database — tabelle e funzioni del lettore
**Files:** Create `supabase/migrations/20261213120000_lettore_esp.sql`; prova `scripts`-less: file temporaneo `dbg-lettore.mjs` in root, cancellato a fine task.
**Interfaces — Produces:** tabelle `esp_lettori(id uuid, organization_id, nome, priorita int, token_hash text unique, ultimo_segnale_at, versione, n_ordine, creato_at)`, `esp_richieste(id uuid, organization_id, codice, reparto int null, stato text check in (in_attesa,in_corso,completata,non_trovato,errore), risultato jsonb, errore text, lettore_id, creata_at, presa_at, finita_at)`; funzioni `esp_lettore_segnale(p_token text, p_versione text, p_n_ordine text) returns boolean`, `esp_lettore_prendi(p_token text) returns table(id uuid, codice text, reparto int)`, `esp_lettore_chiudi(p_token text, p_id uuid, p_stato text, p_risultato jsonb, p_errore text) returns boolean`; tutte `security definer set search_path = public`, `grant execute to anon, authenticated`; tabelle con RLS: select per `get_user_organization_id()`, nessuna policy di scrittura.
- [ ] Scrivere la prova `dbg-lettore.mjs` (client anon + service): crea due lettori (priorità 1 e 2) con token noti, inserisce 2 richieste; verifica: token sbagliato → `prendi` vuota e `segnale` false; riserva con principale col segnale fresco → vuota; principale prende la prima (stato `in_corso`), seconda chiamata prende la seconda; `chiudi` con token dell'altro lettore → false; principale col segnale vecchio di 2 min → la riserva prende; richiesta `in_corso` da 4 min → diventa `errore` alla `prendi` successiva. Pulisce tutto.
- [ ] Eseguirla: Expected FAIL (funzioni inesistenti).
- [ ] Scrivere la migrazione (presa con `for update skip locked`), applicarla con `supabase db query --linked -f`.
- [ ] Rieseguire la prova: Expected tutte le verifiche OK. Cancellare `dbg-lettore.mjs`. Commit.

### Task 2: Regole pure del lettore e della coda
**Files:** Create `lib/esp/lettore-regole.ts`, `lib/esp/lettore-regole.test.ts`.
**Interfaces — Produces:** `codicePerCRM(codice: string): string`, `parseNumero(testo: string | null): number | null` (porting identico da scraper.js); `rigaPrezzoDaEsp(json: RisultatoEsp): { prezzo, disponibile_al, disponibile_ct, qty_al, qty_ct, campiArticolo: { descrizione?, immagine_url?, um?, prezzo_acquisto? } }` (oggi duplicata in `getPrezzoLive` e `/api/sync-prezzi`); `lettoreAcceso(segnali: (string|null)[], ora: number): boolean` (2 min); `type EsitoEsp = { esito: 'ok'; json: RisultatoEsp } | { esito: 'non_trovato' | 'errore' | 'spento' | 'scaduta' }`; `attendiEsito(leggi: () => Promise<{stato, risultato, errore} | null>, attendi: (ms) => Promise<void>, adesso: () => number, maxMs = 90000, passoMs = 1000): Promise<EsitoEsp>`.
- [ ] Test: `codicePerCRM('AB_PVC')='AB'`, invariato senza suffisso; `parseNumero('1.234,50 €')` come lo scraper (1.2345 → rispettare il comportamento originale: togli non cifre, prima virgola→punto), `'0'`→null; `rigaPrezzoDaEsp` con `totale` assente usa `prezzo` per `prezzo_acquisto`, prezzo stringa «12,50» → 12.5; `lettoreAcceso` vero a 119 s, falso a 121 s e con tutti null; `attendiEsito` con stato `completata` al 3° giro → ok, `non_trovato` → non_trovato, mai chiusa con orologio finto → `scaduta` dopo 90 s.
- [ ] RED, implementare, GREEN. Commit.

### Task 3: WinStudio usa la coda
**Files:** Create `lib/esp/coda.ts` (server: `chiediPrezzoEsp(codice: string, reparto?: number | null): Promise<EsitoEsp>`, `getLettoriEsp(): Promise<{ nome, priorita, ultimo_segnale_at, versione, n_ordine }[]>`); Modify `actions/magazzino.ts` (`getPrezzoLive`, `getScraperPreventivo` → `n_ordine` del lettore acceso di priorità migliore, togliere `warmupESPBackend`), `app/api/sync-prezzi/route.ts`, `components/magazzino/TabellaProdotti.tsx` (togliere warmup).
**Interfaces — Consumes:** Task 1 tabelle, Task 2 `rigaPrezzoDaEsp`, `lettoreAcceso`, `attendiEsito`.
- `chiediPrezzoEsp`: `requireAccesso` non serve (chiamata da codice già protetto); client di servizio con `organization_id = await getOrgId()`; nessun lettore acceso → `spento` senza inserire.
- Mappa esiti nei punti di chiamata come i codici HTTP di oggi: `ok`→200, `non_trovato`→404, il resto → «errore» (cache scaduta se c'è).
- [ ] `npx tsc --noEmit -p .` e `npx vitest run lib/esp` puliti; `grep ESP_BACKEND_URL` senza risultati in app/actions/lib. Commit.

### Task 4: Riquadro «Lettore prezzi ESP» in Collegamenti
**Files:** Create `components/impostazioni/LettoreEspStato.tsx`; Modify `components/impostazioni/SezioneCollegamenti.tsx` e la pagina che la carica (passare `getLettoriEsp()`).
- Righe per PC: nome, «principale»/«riserva», «attivo» (verde) se segnale < 2 min altrimenti «spento da <tempo>», versione; nessun PC → «Nessun lettore installato».
- [ ] tsc + lint puliti. Commit.

### Task 5: Programma del lettore
**Files:** Create `lettore-esp/package.json` (`type: module`, dipendenza `playwright-core` stessa versione di ESP-Backend), `lettore-esp/src/config.ts`, `log.ts`, `rpc.ts` (fetch a `/rest/v1/rpc/...` con apikey anon), `scraper.ts` (porting di scraper.js: stesso flusso, niente `crm_sessions`/sparticuz, `chromium.launch({ channel: 'msedge', headless: true })`, `n_ordine` salvato in `stato.json` accanto al `.env`), `lettore.ts` (main: segnale 30 s, ciclo prendi 1,5 s, una alla volta, `chiudi` con `completata`/`non_trovato`/`errore`, errori mai fatali); Modify `tsconfig.json` exclude `lettore-esp`.
**Interfaces — Consumes:** Task 1 funzioni SQL; Task 2 `codicePerCRM`, `parseNumero` (importate da `../../lib/esp/lettore-regole.ts`, copiate dall'installatore come fa il ponte).
- [ ] `node --check`/avvio a secco con config finta: parte, logga «token non valido» senza uscire. Prova reale rimandata a dopo l'installazione (servono le credenziali Edilsider dell'utente). Commit.

### Task 6: Cartella installabile
**Files:** Create `lettore-esp/prepara-cartella.ps1` (dal repository: registra il lettore in `esp_lettori` con token casuale — via `.env.local` service key — e crea `<Desktop>\LettoreESP-<nome>` con `node.exe` copiato, `node_modules` (`npm ci --omit=dev`), `src`, `lib/esp/lettore-regole.ts`, `config.json` {supabaseUrl, anonKey, token, priorita, nome}, `Installa.cmd`, `installa.ps1`, `Disinstalla.cmd`); `lettore-esp/installa.ps1` (ferma la vecchia istanza, copia in `C:\LettoreESP`, `Get-Credential` per utente/password Edilsider → `.env`, permessi solo utente/SYSTEM/admin come il ponte, avvio automatico `.vbs` nella cartella Esecuzione automatica sovrascritto non duplicato, avvio subito); `Disinstalla.cmd`.
- [ ] Eseguire `prepara-cartella.ps1 -Nome "PC ufficio" -Priorita 1` e `-Nome "PC Almin" -Priorita 2`: Expected due cartelle sul Desktop, due righe in `esp_lettori`, nessuna chiave di servizio nei file (`grep -r service_role` vuoto).
- [ ] Commit (le cartelle non vanno nel repository).

### Task 7: Verifica e consegna
- [ ] `npm test`, `npm run lint`, `RESEND_API_KEY=x npm run build` verdi. Revisione finale, correzioni, merge, push, deploy verificato. Memoria + PRD.
- [ ] L'utente lancia `Installa.cmd` su questo PC; prova reale di un prezzo dal Magazzino e dall'Archivio inox; log del lettore letto.
