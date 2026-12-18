# Certificati di trasmittanza dal rilievo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dalle voci FP di un rilievo calcolare l'Uw come FP PRO (UNI EN ISO 10077-1) e stampare i certificati per cliente/tecnico ENEA, con la stampa spenta finché il banco di prova contro FP PRO non torna.

**Architecture:** Il ponte copia in sola lettura da FP PRO gli Uf per incrocio di profili, i Psi, i comuni→zona. Il calcolo è logica pura in `lib/fppro/trasmittanza/` sopra la geometria esistente (`pezziECampi` con sezioni DXF vere e accostamenti FP). Una server action prepara i dati, una pagina nel rilievo mostra Uw/blocchi e i parametri (Ug, basso emissivo, canalina calda, zona), una route `(print)` stampa da una fotografia salvata.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (RLS per organizzazione), Vitest, ponte Node (`vite-node`) con MySQL in sessione READ ONLY.

**Spec:** `docs/superpowers/specs/2026-12-17-certificati-trasmittanza-design.md`

## Global Constraints

- FP PRO si legge soltanto: ogni accesso MySQL passa da `ponte/src/mysql-sola-lettura.ts` (`apriDbSolaLettura`), nessun file scritto sotto `C:\FP_PRO`.
- Formula: `Uw = (Ag·Ug + Ap·Up + Af·Uf + Lg·Psi_g + Lp·Psi_p) / (Ag + Ap + Af)`; aree in m² a 6 decimali, Uw arrotondato a 2 decimali.
- Mai `LARGHEZZE_PREDEFINITE` nel calcolo della trasmittanza: profilo senza `fp_profili_sezioni.vista` → voce bloccata col codice mancante.
- Psi dalla tabella FP (`materiale × basso emissivo × canalina calda`), mai scritto a mano, mai 0 (riga non trovata → blocco).
- Uf = 7 o ≤ 0 → blocco ("valore segnaposto di FP"). Uf di serie (riga con codici vuoti) ammesso ma dichiarato nel certificato.
- Niente avvolgibili/cassonetti/Uws; solo voci FP (`rilievo_veloce_voci.fp` non nullo), le altre "non comprese".
- Limiti ENEA DM 6/8/2020 all. E (A 2,60 · B 2,60 · C 1,75 · D 1,67 · E 1,30 · F 1,00 W/m²K) **verificati sul testo del decreto** prima di scriverli; mai la tabella FP `trasmtermica_zone`.
- Cliente sempre "Nome Cognome". Testi dell'interfaccia in italiano. Ogni sottopagina con `PulsanteIndietro`.
- Migrazioni applicate con `supabase db query --linked -f <file>` (mai `db push`). Select di elenco con `selectAll()` (limite PostgREST 1000).
- Stampa spenta (`STAMPA_CERTIFICATI_ATTIVA = false`) fino al Task 9.

## Review Focus

1. Override Ug sulla voce scritto dall'ufficio e poi telefono che sincronizza la voce: l'override deve restare (colonna separata, `updated_at` non toccato) — test nel Task 6.
2. Ug scritto con la virgola ("1,1"), vuoto, 0 o negativo: "1,1" vale 1,1; gli altri bloccano con motivo chiaro, niente Uw — test nel Task 2.
3. Rilievo con voci FP e voci disegnate/inox mescolate, e voce con quantità > 1: le non-FP elencate come "non comprese", la quantità mostrata ma non cambia l'Uw — test nel Task 5.
4. Comune del cantiere non trovato o cliente senza indirizzo: zona scelta a mano; senza zona la stampa resta bloccata con motivo — test nel Task 6.
5. Ristampa di un certificato dopo una nuova sincronizzazione che cambia un Uf: il PDF ristampato resta identico (fotografia) e la pagina avvisa che ricalcolando oggi esce diverso — test nel Task 7.

---

### Task 1: Tabelle e sincronizzazione dei dati termici di FP PRO

**Files:**
- Create: `supabase/migrations/20261217100000_trasmittanza.sql`
- Modify: `lib/fppro/sync-tabelle.ts` (`TABELLE_SYNC`, in coda)
- Test: `lib/fppro/sync-tabelle.test.ts`

**Interfaces:**
- Produces (Supabase, schema come le altre `fp_*`: `id, organization_id, fp_id, presente, sincronizzato_at, dati, impronta, segno_server`, `UNIQUE(organization_id, fp_id)`, RLS select `organization_id = get_user_organization_id()`, trigger `imposta_segno_server`):
  - `fp_trasmittanze_incroci`: `uf numeric, profili jsonb` (array ordinato `{serie: string|null, codice: string|null}[]`, solo le coppie fino all'ultima non vuota), `binario int`, `variante text`.
  - `fp_psi_vetri`: `materiale int, basso_emissivo bool, canalina_calda bool, psi numeric`.
  - `fp_comuni_zone`: `comune text, provincia_fp_id int, zona text, gradi_giorno numeric` + indice `(organization_id, comune)`.
  - Colonne `rilievi_veloci.trasmittanza jsonb` e `rilievo_veloce_voci.trasmittanza jsonb` (default null).
  - Tabella `rilievo_certificati_trasmittanza (id uuid pk, organization_id, rilievo_id uuid references rilievi_veloci on delete cascade, creato_at timestamptz default now(), creato_da uuid, dati jsonb not null)`, RLS select/insert per organizzazione.
  - Materiale della serie: già in `fp_serie.dati->>'idmateriale'` (da `compatta`), nessuna colonna nuova.

- [ ] **Step 1: Test che falliscono** in `sync-tabelle.test.ts`: `mappa` di `termotrasmprofcomb` su `{pkid: 25, trasmittanzatermica: 1.6, serie01:'AL_62UP', codice01:'UP61810', serie02:'AL_62UP', codice02:'UP61851', serie03:'', codice03:null, binarioscorrevole:0, variante:null}` → `{fp_id:25, uf:1.6, profili:[{serie:'AL_62UP',codice:'UP61810'},{serie:'AL_62UP',codice:'UP61851'}], binario:0}`; riga di serie `{pkid:12570, trasmittanzatermica:2.7, serie01:'AL_50PLU'}` → `profili:[{serie:'AL_50PLU',codice:null}]`; `trasmlinearevetri` `{pkid:7, idmateriale:2, bassoemissivo:1, intercalare:0, trasmlineare:0.11}` → `{materiale:2, basso_emissivo:true, canalina_calda:false, psi:0.11}`; `trasmtermica_comuni` mappa `comune, provid, zona, gradigiorno`.
- [ ] **Step 2:** `npx vitest run lib/fppro/sync-tabelle.test.ts` → FAIL (tabelle non definite).
- [ ] **Step 3:** Aggiungi le tre voci a `TABELLE_SYNC` (`mysql`: `termotrasmprofcomb`, `trasmlinearevetri`, `trasmtermica_comuni`; `colonne` = quelle usate da `mappa`). Scrivi la migrazione.
- [ ] **Step 4:** `npx vitest run lib/fppro/sync-tabelle.test.ts` → PASS.
- [ ] **Step 5:** Applica la migrazione: `npx supabase db query --linked -f supabase/migrations/20261217100000_trasmittanza.sql`; verifica con una select che le tabelle esistono vuote. Rilancia il ponte (`ponte/installa.ps1`) e verifica nel log `fp_trasmittanze_incroci: 2675 righe` (± nuove righe), `fp_psi_vetri: 28`, `fp_comuni_zone: 7949`.
- [ ] **Step 6: Commit** `feat(trasmittanza): tabelle e sincronizzazione Uf incroci, Psi e zone da FP PRO`

### Task 2: Formula, Psi, parametri e limiti di zona

**Files:**
- Create: `lib/fppro/trasmittanza/formula.ts`, `lib/fppro/trasmittanza/limiti.ts`
- Test: `lib/fppro/trasmittanza/formula.test.ts`, `lib/fppro/trasmittanza/limiti.test.ts`

**Interfaces:**
- Produces:
  - `interface Grandezze { ag: number; ap: number; af: number; lg: number; lp: number; ug: number; up: number; uf: number; psiG: number; psiP: number }`
  - `calcolaUw(g: Grandezze): { numeratore: number; denominatore: number; uw: number }` (uw a 2 decimali)
  - `interface RigaPsi { materiale: number; basso_emissivo: boolean; canalina_calda: boolean; psi: number }`
  - `psiVetro(righe: RigaPsi[], materiale: number, bassoEmissivo: boolean, canalinaCalda: boolean): number | null`
  - `interface ParametriVetro { ug: number; bassoEmissivo: boolean; canalinaCalda: boolean }`
  - `leggiUg(testo: string): number | null` (accetta virgola; null se vuoto, non numero, ≤ 0)
  - `parametriVoce(rilievo: Partial<ParametriVetro> | null, voce: Partial<ParametriVetro> | null): ParametriVetro | null` (vince la voce campo per campo)
  - `type Zona = 'A'|'B'|'C'|'D'|'E'|'F'`; `LIMITI_UW: Record<Zona, number>`; `FONTE_LIMITI: string`; `esitoLimite(uw: number, zona: Zona): { limite: number; rispettato: boolean }`

- [ ] **Step 1: Test che falliscono** (valori dai calcoli salvati in FP PRO):
  - edilsider: `calcolaUw({ag:2.649778, ug:1.1, af:1.120222, uf:1.6, ap:0, up:0, lg:0, lp:0, psiG:0, psiP:0})` → `numeratore` ≈ 4.707111 (6 decimali), `denominatore` 3.77, `uw` 1.25.
  - varie: `{ag:1.14207, ug:0.7, af:0.67793, uf:2.99, lg:6.6276, psiG:0.035, …0}` → `denominatore` 1.82, `uw` 1.68.
  - `psiVetro(righe, 2, true, false)` → 0.11; `(2,false,true)` → 0.06; materiale 0 → null.
  - `leggiUg('1,1')` → 1.1; `leggiUg('')`, `leggiUg('0')`, `leggiUg('-1')`, `leggiUg('abc')` → null.
  - `parametriVoce({ug:1.1,bassoEmissivo:true,canalinaCalda:false}, {ug:0.7})` → `{ug:0.7,bassoEmissivo:true,canalinaCalda:false}`; `parametriVoce(null, null)` → null.
  - `esitoLimite(1.3, 'E')` → `{limite:1.3, rispettato:true}`; `esitoLimite(1.31, 'E')` → `rispettato:false`.
- [ ] **Step 2:** `npx vitest run lib/fppro/trasmittanza` → FAIL.
- [ ] **Step 3:** Prima di scrivere `LIMITI_UW` verifica i valori sul testo del DM 6 agosto 2020, allegato E (fonte ufficiale: Gazzetta Ufficiale o MASE/ENEA). Se differiscono da quelli dello spec, fermati e riferisci. Scrivi `FONTE_LIMITI` con decreto e allegato. Implementa.
- [ ] **Step 4:** `npx vitest run lib/fppro/trasmittanza` → PASS.
- [ ] **Step 5: Commit** `feat(trasmittanza): formula 10077-1, Psi e limiti di zona`

### Task 3: Ricerca dell'Uf di un incrocio come FP PRO

**Files:**
- Create: `lib/fppro/trasmittanza/incroci.ts`
- Test: `lib/fppro/trasmittanza/incroci.test.ts`

**Interfaces:**
- Produces:
  - `interface RigaIncrocio { fp_id: number; uf: number; profili: { serie: string | null; codice: string | null }[]; binario: number }`
  - `interface Sezione { profili: { serie: string; codice: string }[]; binario: number }`
  - `type EsitoUf = { uf: number; origine: 'incrocio' | 'serie'; fpId: number } | { bloccato: string }`
  - `cercaUf(righe: RigaIncrocio[], s: Sezione): EsitoUf`

Regola copiata da `GET_TTPROFILI` / `GET_TTPROFILI_DEFAULT` (`C:\FP_PRO\Sql\TermoTrasm.xml`): stessa sequenza di (serie, codice) nell'ordine dato **o** in quello inverso, stessa lunghezza, stesso `binario`; se nessuna, riga della serie del primo profilo con tutti i codici vuoti (origine `'serie'`); se nessuna, blocco `"Manca Uf per <codici>"`; Uf = 7 o ≤ 0 → blocco `"Uf segnaposto di FP per <codici>"`.

- [ ] **Step 1: Test che falliscono** con righe reali: `[AL_62UP UP61810, AL_62UP UP61851] bin 0` → 1.6; stessa al contrario → 1.6; `AL_SL65 [TT6603A, TT6611] bin 3` → 3.52 e `[TT6611, TT6603A] bin 1` → 3.48 (il binario distingue); `[TT6603A, TT6611] bin 0` senza riga → riga di serie se c'è; riga di serie con Uf 7 (`AL_30MM`) → `bloccato` contenente "segnaposto"; nessuna riga → `bloccato` contenente i codici.
- [ ] **Step 2:** `npx vitest run lib/fppro/trasmittanza/incroci.test.ts` → FAIL.
- [ ] **Step 3:** Implementa `cercaUf` (confronto codici senza maiuscole/minuscole, serie come scritte).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(trasmittanza): Uf per incrocio di profili come FP PRO`

### Task 4: Aree, perimetri e sezioni della voce dalla geometria vera

**Files:**
- Modify: `lib/fppro/calcolo/geometria.ts` (`pezziECampi`: nuovo campo nel risultato)
- Create: `lib/fppro/trasmittanza/aree.ts`
- Test: `lib/fppro/trasmittanza/aree.test.ts`, `lib/fppro/calcolo/geometria.test.ts` (nessuna regressione)

**Interfaces:**
- Consumes: `pezziECampi`, `alberoDellaVoce`, `sceltaAccostamenti`, `applicaAccostamenti`, `codiceDaDxf`, `SezioneProfilo`.
- Produces:
  - in `pezziECampi` il risultato aggiunge `bordi: BordoSezione[]` con `interface BordoSezione { codici: string[]; lunghezza: number; larghezza: number; binario: number }`: una voce per ogni linea di profili tra un riempimento e il bordo esterno o il riempimento vicino; `codici` dal riempimento verso l'esterno (o da un riempimento all'altro attraverso la divisione), `larghezza` = somma delle viste in quella linea, `binario` dal nodo scorrevole (0 per i battenti; per gli scorrevoli il valore di FP `BinarioScorrevole`, 1 = interno, 3 = esterno come nei calcoli salvati di AL_SL65). Ogni linea comune a due riempimenti compare una volta sola. Regola **dedotta** dalle posizioni FP (`termotrasmposizionesezione`: T, TA, AA, AM, AMA, TAZ, T1–T3…): da confermare nel Task 9.
  - `interface AreeVoce { ag: number; ap: number; af: number; lg: number; lp: number; bordi: BordoSezione[]; vetri: number; pannelli: number }`
  - `type EsitoAree = AreeVoce | { bloccato: string[] }`
  - `areeVoce(input: Pick<InputVoce, 'albero'|'telai'|'anta'|'L'|'H'|'L0'|'H0'|'quote'|'accostamenti'|'pannelliScelti'>, sezione: (codice: string) => SezioneProfilo | null): EsitoAree`

Regole: tutti i profili dell'albero della voce devono avere sezione, altrimenti `bloccato: ['Manca la sezione DXF di <codice>', …]`. Struttura con ante (8610/8620) e nessuna variante di accostamenti → `bloccato: ['Struttura mai calcolata in FP PRO: calcolarla una volta in FP']`. Ag/Lg e Ap/Lp dalle `campi[].zona` (zona visibile, non le misure di taglio), mm → m; `af = L·H − ag − ap`.

- [ ] **Step 1: Test che falliscono** con le fixture `lib/fppro/__fixtures__/ekos-2-ante.str.xml` e `commessa-170-26G.*` (stesso caricamento di `geometria.test.ts`): `ag + ap + af` = L·H in m²; con una sezione mancante → `bloccato` contenente il codice; senza accostamenti su struttura con ante → `bloccato` "mai calcolata"; finestra a 2 ante → 4 bordi esterni per anta e 1 bordo centrale con 3 codici (anta, riporto/battuta, anta); nessun bordo duplicato.
- [ ] **Step 2:** `npx vitest run lib/fppro/trasmittanza/aree.test.ts lib/fppro/calcolo` → FAIL solo i nuovi.
- [ ] **Step 3:** Implementa `bordi` in `pezziECampi` (passando lungo la visita, per ogni lato della zona, i profili già attraversati) e `areeVoce`.
- [ ] **Step 4:** `npx vitest run lib/fppro` → PASS tutto (motore prezzi invariato).
- [ ] **Step 5: Commit** `feat(trasmittanza): aree, perimetri e sezioni della voce dalle sezioni vere`

### Task 5: Calcolo della trasmittanza di una voce e di un rilievo

**Files:**
- Create: `lib/fppro/trasmittanza/voce.ts`
- Test: `lib/fppro/trasmittanza/voce.test.ts`

**Interfaces:**
- Consumes: Task 2, 3, 4.
- Produces:
  - `interface IncrocioUsato { codici: string[]; binario: number; uf: number; origine: 'incrocio' | 'serie'; area: number }`
  - `type EsitoVoceTrasmittanza = { ok: true; grandezze: Grandezze; numeratore: number; denominatore: number; uw: number; incroci: IncrocioUsato[]; avvisi: string[] } | { ok: false; motivi: string[] }`
  - `calcolaTrasmittanzaVoce(a: { aree: EsitoAree; serie: string; materiale: number | null; parametri: ParametriVetro | null; incroci: RigaIncrocio[]; psi: RigaPsi[] }): EsitoVoceTrasmittanza`
  - `interface VoceRilievoT { id: string; numero: number; descrizione: string; quantita: number; fp: boolean }`
  - `riepilogoRilievo(voci: VoceRilievoT[], esiti: Map<string, EsitoVoceTrasmittanza>): { calcolate: (VoceRilievoT & { esito: Extract<EsitoVoceTrasmittanza, { ok: true }> })[]; bloccate: (VoceRilievoT & { motivi: string[] })[]; nonComprese: VoceRilievoT[] }`

Uf medio = media degli Uf delle sezioni pesata sull'area di ciascuna (`lunghezza × larghezza`): pesatura **dedotta**, da confermare nel Task 9. Raccoglie tutti i motivi (non si ferma al primo). Avviso per ogni incrocio con origine `'serie'`. Materiale null o 0 → motivo "Materiale della serie non impostato in FP PRO". Pannelli: Up/Psi_p da questa versione = motivo "pannelli non ancora gestiti" (nessun Up in FP oggi).

- [ ] **Step 1: Test che falliscono:** aree finte con due bordi (Uf 1.6 area 0.1 e Uf 2.0 area 0.3) → `grandezze.uf` 1.9; parametri null → motivo "Ug mancante"; Psi non trovato → motivo; un incrocio di serie → `ok` con avviso; aree bloccate + Ug mancante → entrambi i motivi; `riepilogoRilievo` con 1 voce FP ok, 1 bloccata, 1 disegnata, quantità 3 sulla ok → tre gruppi corretti, Uw della voce invariato dalla quantità.
- [ ] **Step 2:** `npx vitest run lib/fppro/trasmittanza/voce.test.ts` → FAIL.
- [ ] **Step 3:** Implementa.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(trasmittanza): calcolo Uw della voce e riepilogo del rilievo`

### Task 6: Server action e pagina "Trasmittanze" nel rilievo

**Files:**
- Create: `actions/trasmittanza.ts`, `app/(dashboard)/rilievo/trasmittanze/[id]/page.tsx`, `components/rilievo-fp/Trasmittanze.tsx`, `lib/fppro/trasmittanza/stato.ts`
- Modify: `app/(dashboard)/rilievo/calcolo/[id]/page.tsx` (pulsante "Trasmittanze"), `lib/fppro/sync-rilievi.ts` solo se serve a non sovrascrivere `trasmittanza`
- Test: `lib/fppro/trasmittanza/parametri-rilievo.test.ts`, `lib/fppro/sync-rilievi.test.ts`

**Interfaces:**
- Consumes: Task 1–5; pattern di caricamento di `calcolaRilievoFp` in `actions/calcolo-fp.ts` (strutture, accostamenti, sezioni via `inLista`) — estrai in una funzione condivisa solo ciò che serve, senza cambiare il calcolo prezzi.
- Produces:
  - `lib/fppro/trasmittanza/stato.ts`: `export const STAMPA_CERTIFICATI_ATTIVA = false`
  - `interface ParametriRilievoT extends Partial<ParametriVetro> { comune?: string; zona?: Zona }`
  - `getTrasmittanzeRilievo(rilievoId: string): Promise<{ parametri: ParametriRilievoT; voci: (VoceRilievoT & { esito: EsitoVoceTrasmittanza | null; override: Partial<ParametriVetro> | null })[]; zonaProposta: Zona | null; stampa: { attiva: boolean; motivi: string[] } } | { errore: string }>`
  - `salvaParametriTrasmittanza(rilievoId: string, p: ParametriRilievoT): Promise<{ ok: true } | { errore: string }>` (scrive `rilievi_veloci.trasmittanza`)
  - `salvaTrasmittanzaVoce(voceId: string, p: Partial<ParametriVetro> | null): Promise<{ ok: true } | { errore: string }>` (scrive solo `rilievo_veloce_voci.trasmittanza`, **senza toccare `updated_at`**)
  - `motiviStampa(p: ParametriRilievoT, esiti: EsitoVoceTrasmittanza[], attiva: boolean): string[]` (puro, in `lib/fppro/trasmittanza/voce.ts`)

`requireAccesso('rilievo', 'lettura'|'scrittura')`. Zona proposta dal comune del cantiere/cliente (`ClienteSnapshotRilievo`) cercato in `fp_comuni_zone` senza maiuscole/accenti; modificabile. Pagina: `PulsanteIndietro`, campi Ug (testo, `leggiUg`), spunte basso emissivo e canalina calda, comune + zona; tabella voci (n., descrizione, L×H, quantità, Uw o motivi in rosso, avvisi in arancio); su ogni voce "Vetro diverso" apre l'override; voci non comprese in fondo; pulsante "Stampa certificati" disabilitato con i motivi (`stampa.motivi`), tra cui "Verifica contro FP PRO in corso" finché `STAMPA_CERTIFICATI_ATTIVA` è false.

- [ ] **Step 1: Test che falliscono:** `motiviStampa` senza zona → contiene "zona climatica"; con flag false → contiene "Verifica"; tutte ok + zona + flag true → `[]`. In `sync-rilievi.test.ts`: una voce arrivata dal telefono senza campo `trasmittanza` non azzera quello salvato (stessa garanzia di `assegnazioni_grafico`).
- [ ] **Step 2:** `npx vitest run lib/fppro` → FAIL i nuovi.
- [ ] **Step 3:** Implementa action, pagina e componente.
- [ ] **Step 4:** `npx vitest run` → PASS; `npm run lint` → nessun errore; `npm run build` (con `RESEND_API_KEY` fittizia se manca) → ok.
- [ ] **Step 5:** Prova nel browser (dev server, rilievo reale con voci FP): Ug "1,1" con spunte → Uw per le voci calcolabili, motivi per le altre; override su una voce cambia solo quella; ricaricando i valori restano.
- [ ] **Step 6: Commit** `feat(trasmittanza): pagina Trasmittanze nel rilievo con parametri vetro e zona`

### Task 7: Certificato PDF da fotografia salvata

**Files:**
- Create: `app/(print)/rilievo/[id]/trasmittanze/page.tsx`, `components/rilievo-fp/CertificatoTrasmittanza.tsx`, `lib/fppro/trasmittanza/fotografia.ts`
- Modify: `actions/trasmittanza.ts` (`emettiCertificati`, `getCertificato`)
- Test: `lib/fppro/trasmittanza/fotografia.test.ts`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - `interface FotografiaCertificati { versione: 1; creato: string; cliente: string /* "Nome Cognome" */; cantiere: string; comune: string; zona: Zona; limite: number; fonteLimiti: string; azienda: { ragioneSociale: string; indirizzo: string; piva: string; logo: string | null }; voci: { numero: number; descrizione: string; serie: string; L: number; H: number; quantita: number; esito: Extract<EsitoVoceTrasmittanza, { ok: true }>; parametri: ParametriVetro }[]; sincronizzazione: string /* sincronizzato_at più recente delle tabelle usate */ }`
  - `creaFotografia(...)`: pura; `differenzeDaOggi(f: FotografiaCertificati, oggi: Map<number, EsitoVoceTrasmittanza>): string[]` (voci il cui Uw ricalcolato è diverso)
  - `emettiCertificati(rilievoId: string): Promise<{ id: string } | { errore: string }>` — rifiuta se `motiviStampa` non è vuoto; inserisce in `rilievo_certificati_trasmittanza`.
  - `getCertificato(id: string): Promise<{ fotografia: FotografiaCertificati; differenze: string[] } | { errore: string }>`

Layout A4 (come le altre stampe `(print)`): pagina 1 riepilogo (azienda, cliente, cantiere, comune/zona, tabella n./tipologia/serie/L×H/q.tà/area/Uw/limite/esito); poi una pagina per voce come `C:\FP_PRO\Termotrasmittanza.ita`: "Calcolo della trasmittanza termica effettuato in conformità alla norma UNI EN ISO 10077-1", la formula, ogni grandezza con unità (Ag m², Ug W/m²K "dichiarato dal fornitore della vetrocamera", Af, Uf medio, Lg m, Psi_g W/mK), tabella degli incroci (codici, Uf, origine "incrocio"/"di serie"), risultato "Uw = x,xx W/m²K", limite di zona e fonte, spazio timbro e firma. Dati azienda da `getSettings()` come nelle stampe dei preventivi.

- [ ] **Step 1: Test che falliscono:** `creaFotografia` mette il cliente come "Nome Cognome"; `differenzeDaOggi` con Uf cambiato su una voce → `['Voce 2: oggi 1,32 invece di 1,30']`, identica → `[]`.
- [ ] **Step 2:** `npx vitest run lib/fppro/trasmittanza/fotografia.test.ts` → FAIL.
- [ ] **Step 3:** Implementa; la route legge **solo** la fotografia (mai ricalcola); avviso a video (non in stampa) se `differenze` non è vuoto.
- [ ] **Step 4:** → PASS; con flag forzato a true solo in locale, stampa di prova da Chrome (Page.printToPDF) e controllo visivo: niente righe tagliate, una voce per pagina. Rimetti il flag a false.
- [ ] **Step 5: Commit** `feat(trasmittanza): certificati A4 da fotografia salvata`

### Task 8: Strumento del banco di prova contro FP PRO

**Files:**
- Create: `ponte/strumenti/banco-trasmittanza.ts`
- Modify: `ponte/strumenti/banco-prova.ts` (estrai in `ponte/strumenti/commesse-fp.ts` la ricostruzione delle voci dai jobrecord, senza cambiarne il comportamento)

**Interfaces:**
- Consumes: Task 4–5; `apriDbSolaLettura`; tabelle FP `statocommesse` (`NomeCommessa`), `stato_commesse_termotrasmittanza` (`label` = numero voce), `stato_commesse_termtrasmprofcomb`.
- Produces: `npx vite-node ponte/strumenti/banco-trasmittanza.ts [filtro]` → per ogni voce con calcolo FP: confronto incroci (stessi codici e binario, a prescindere dall'ordine), Ag, Af, Lg (scarto %), Uf medio, Uw; report in `C:\WinStudioPonte\banco\trasmittanza-<data>.txt` (fuori dal repository: contiene clienti) e riepilogo a video "N voci, M identiche al centesimo".

- [ ] **Step 1:** Implementa usando Ug/Psi del calcolo FP salvato (`trasmtermicavetricustom`, `psivetricustom`) come parametri, così il confronto isola geometria e Uf.
- [ ] **Step 2:** Esegui sui due calcoli già presenti (edilsider etichetta 12, varie 21/22 se l'archivio è leggibile): il report si genera senza errori.
- [ ] **Step 3: Commit** `feat(trasmittanza): banco di prova contro i calcoli salvati in FP PRO`

### Task 9: Banco con i calcoli dell'utente e accensione della stampa (dopo l'avviso dell'utente)

**Prerequisito:** l'utente ha fatto 5–10 calcoli in FP PRO (battente 1 e 2 ante, fisso, traverso/montante, scorrevole, ≥ 3 serie).

**Files:** quelli dei Task 4–5 secondo le differenze trovate; `lib/fppro/trasmittanza/stato.ts`.

- [ ] **Step 1:** `npx vite-node ponte/strumenti/banco-trasmittanza.ts` sui nuovi calcoli.
- [ ] **Step 2:** Per ogni differenza trova dove FP scrive la regola (posizioni sezione, jobrecord, .STR, DXF) e riportala; aggiungi il caso come test nel file del task che la possiede. Mai costanti tarate per far tornare il banco (`feedback_copiare_regole_fppro`). Conferma o correggi le due regole dedotte: individuazione delle sezioni (Task 4) e pesatura dell'Uf medio (Task 5; caso guida AL_SL65 3,52/3,48/3,57 → 3,51).
- [ ] **Step 3:** Criterio: incroci identici, Ag/Af/Lg entro ±0,5%, Uw uguale al centesimo su **tutte** le voci del banco. Se una tipologia non torna e la regola non si trova, bloccala con motivo esplicito invece di stimarla, e dillo all'utente.
- [ ] **Step 4:** `STAMPA_CERTIFICATI_ATTIVA = true`; `npx vitest run`, `npm run lint`, `npm run build` → ok.
- [ ] **Step 5: Commit** `feat(trasmittanza): banco di prova superato, stampa certificati attiva`; aggiorna PRD e memoria del progetto.
