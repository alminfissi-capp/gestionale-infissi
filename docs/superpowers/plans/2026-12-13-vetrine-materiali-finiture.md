# Vetrine: materiali e finiture — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** vetrine in inox (S/L/G) o ferro (N/Z), progettate solo con i profili dell'archivio, tubi scritti `40x20x2.S` ovunque, trasferimento bloccato con tubi non in archivio o senza prezzo.

**Architecture:** tabella pura delle finiture in `lib/inox/finiture.ts`; motore toccato solo per nomi/etichette e i 5 €/kg; colonna `inox_vetrine.materiale`; elenco dei profili disponibili (`chiave k|f`) letto dall'archivio e passato all'editor; controllo `tubiDaSistemare` condiviso tra avvisi e server.

**Tech Stack:** Next.js 16, Supabase (CLI `db query --linked -f`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-vetrine-materiali-finiture-design.md`

## Global Constraints
- Finiture: `'sat' | 'lucido' | 'grezzo' | 'nero' | 'zincato'`; sigle S/L/G/N/Z; inox = sat/lucido/grezzo, ferro = nero/zincato.
- Etichetta: `40x20x2.S`, `50x10x1,5.G` (x minuscola, spessore con virgola, sigla dopo il punto).
- Ferro: solo misure del catalogo del motore con spessore 1,5 / 2 / 3.
- Motore: nessun calcolo cambia; `npx vitest run lib/inox/motore` deve restare verde senza toccare i valori attesi.
- Action: mai lanciare verso il browser, `{ errore }`; permessi `requireAccesso('rilievo'[, 'scrittura'])`.
- Vetrine esistenti = inox; finiture sat/grezzo invariate.

## Review Focus
- Progetto vecchio con `prices.kg` = {sat, grezzo}: tubo lucido senza €/m → prezzo 0 → avviso e trasferimento bloccato (non NaN).
- Cambio materiale inox→ferro con tubo 1,2 mm: prende nero, resta segnalato, il trasferimento si blocca.
- `normalizzaProgetto` con finitura dell'altro materiale (salvataggio manomesso): portata alla prima del materiale.
- Tubo in vetrina non più in archivio: resta nel menu `(non in archivio)`, non sparisce né cambia.
- Descrizioni ESP ferro con maiuscole/minuscole e trattini variabili (`TUBOLARE RETTangolo 40X10X1,5 mm. NERO - S235J2H`).

---

### Task 1: Finiture e motore
**Files:** Create `lib/inox/finiture.ts`, `lib/inox/finiture.test.ts`; Modify `lib/inox/motore/core.js`, `lib/inox/motore/index.d.ts`
**Interfaces — Produces:** `Finitura`, `Materiale`, `FINITURE` (ordine S,L,G,N,Z), `sigla(f)`, `nomeFinitura(f)`, `materialeDi(f)`, `finitureDi(m)`, `etichettaTubo(k, f)`, `SPESSORI_FERRO = [1.5, 2, 3]`, `misureDi(m): string[]` (chiavi CAT, ferro filtrate per spessore). Motore: `finName` con 5 nomi, nuova `util.ktag(k, f)` = etichetta; usata in `lab` dei tubi (core.js:186), colonna Profilo distinta (488), titolo piano barre (489, senza finName ripetuto), CSV (509); `defaultProject().prices.kg` con 5 chiavi (lucido/nero/zincato 0); `Finitura` in index.d.ts a 5 valori.
- [ ] Test: `etichettaTubo('40x20x2','sat')==='40x20x2.S'`, `etichettaTubo('50x10x1.5','grezzo')==='50x10x1,5.G'`, `materialeDi('zincato')==='ferro'`, `finitureDi('inox')` = sat,lucido,grezzo; `misureDi('ferro')` contiene solo spessori 1.5/2/3 e include `'40x20x2'`; motore: `E.util.finName('lucido')==='lucido'`, il `lab` di un tubo in `E.svg`/`pieces` contiene `.S`.
- [ ] RED → implementa → `npx vitest run lib/inox` verde (test motore invariati).
- [ ] Commit `feat(inox): finiture S/L/G/N/Z e etichette 40x20x2.S nel motore`.

### Task 2: Archivio e DB
**Files:** Create `supabase/migrations/20261213150000_vetrine_materiali.sql`; Modify `lib/inox/esp.ts` (+test), `lib/inox/archivio.ts`, `lib/inox/archivio-db.ts`, `actions/inox-archivio.ts`, `components/inox/archivio/TabellaProfili.tsx`, `components/inox/SceltaTubo.tsx`
**Interfaces — Produces:** `ImpostazioniInox.kg: Record<Finitura, number>`; `leggiTubolare` riconosce inox SATINATO/GREZZO/LUCIDO (finitura prima della misura) e ferro NERO/ZINCATO (misura prima), case-insensitive; `proposteTubi(catalogo, esistenti, materiale)`; `proponiCodiciEsp(materiale)`; `profiliDisponibili(articoli): Set<string>` (`k|f`) in `lib/inox/archivio.ts`.
- [ ] Migrazione: CHECK di `inox_articoli.finitura` ai 5 valori; `inox_vetrine.materiale text NOT NULL DEFAULT 'inox' CHECK (materiale IN ('inox','ferro'))`.
- [ ] Test `leggiTubolare`: `TUBOLARE QUADRO 40X40X2MM. NERO S235J2H LUNGHEZZA 6000MM.` → 40,40,2,nero; `TUBOLARE RETTangolo 40X10X1,5 mm. NERO - S235J2H - LUNGHEZZA 6000 MM.` → nero 1.5; `TUBOLARE QUADRO 30X30X1,5MM. ZINCATO DX51D+Z` → zincato; `TUBOLARE RETTANGOLO INOX AISI 304 LUCIDO 40X20X1,5MM.` → lucido; proposte ferro scartano spessore 4. `completaListino` con kg vecchio {sat,grezzo} → 5 chiavi (mancanti 0). `articoliDaListino` accetta le 5.
- [ ] Implementa; azione proposte ferro legge `reparto = 2`; `aggiungiArticoloInox`/`salvaImpostazioniInox` accettano 5 finiture e ferro solo con spessore ammesso.
- [ ] `TabellaProfili`: interruttore Inox/Ferro; elenco filtrato per `materialeDi`; aggiunta con `SceltaTubo` (misure `misureDi`) + finiture del materiale; €/kg del materiale; righe mostrano `etichettaTubo`.
- [ ] Applica la migrazione; `npx vitest run lib/inox` verde; commit `feat(inox): archivio profili inox e ferro con 5 finiture`.

### Task 3: Materiale della vetrina
**Files:** Modify `types/inox.ts`, `lib/inox/listino.ts`, `lib/inox/normalizza.ts`, `lib/inox/finitura.ts` (+tests), `actions/inox.ts`, `components/inox/SchedaProgettoInox.tsx`
**Interfaces — Produces:** `VetrinaInoxRow.materiale: Materiale`; `nuovaVetrina(l, nome, cliente, materiale)` (ferro: tutti i tubi `nero`); `normalizzaProgetto(src, materiale)` (finitura sconosciuta o dell'altro materiale → prima del materiale); `cambiaMateriale(q, finituraArrivo)` (ogni tubo prende quella finitura); `finituraGenerale(p, materiale)` (`'miste'` o una finitura); `applicaFinitura` invariata; `creaVetrina(progettoId, materiale)`; `salvaVetrina` accetta `materiale` e normalizza col materiale salvato o nuovo.
- [ ] Test per `nuovaVetrina` ferro, `normalizzaProgetto` (lucido in vetrina ferro → nero; zincato resta), `cambiaMateriale`, `finituraGenerale` ferro.
- [ ] RED → implementa → verde. «Nuova vetrina» chiede Inox / Ferro (due pulsanti o scelta prima di creare). Commit `feat(inox): materiale della vetrina`.

### Task 4: Editor, avvisi, trasferimento
**Files:** Create `lib/inox/disponibili.ts` (+test); Modify `components/inox/SceltaTubo.tsx`, `components/inox/editor/FaseProgettazione.tsx`, `FinituraGenerale.tsx`, `EditorVetrina.tsx`, `PassoCosti.tsx`, `lib/inox/costi.ts`, `lib/inox/trasferimento.ts` (+test), `actions/inox.ts`, `app/(dashboard)/rilievo/inox/[id]/vetrina/[vid]/page.tsx`
**Interfaces — Produces:** `tubiDaSistemare(p, disponibili: Set<string>): { etichetta: string; motivo: 'non in archivio' | 'senza prezzo' }[]` (tubi usati, `pm(p,k,f) <= 0` = senza prezzo); `SceltaTubo({ voci: {k,f}[], valore: {k,f}, onCambia })` con etichette e `(non in archivio)` per il valore fuori elenco; `noteRigaInox` scrive `Materiale: …` e `Finiture: …`.
- [ ] Test `tubiDaSistemare` (tubo fuori archivio; lucido con kg 0 e senza over; tubo con over > 0 ok) e `noteRigaInox` (aggiorna il test «satinato e grezzo»).
- [ ] Pagina vetrina: `disponibili` da `caricaArchivio`; editor: menu unico tubo+finitura in progettazione (anche «Aggiungi un tubo»), FinituraGenerale con finiture del materiale + cambio materiale (conferma, `cambiaMateriale`, salva `materiale`), avvisi aggiunti da `tubiDaSistemare`; costi e PassoCosti con `etichettaTubo`.
- [ ] `trasferisciInoxInPreventivi`: per ogni vetrina `tubiDaSistemare` con l'archivio → se non vuoto `{ errore: 'Vetrina «…»: sistema i tubi 40x20x2.L (senza prezzo), …' }`, niente creato.
- [ ] `npm test`, lint, tsc verdi; commit `feat(inox): progettazione solo con i profili dell'archivio e blocco del trasferimento`.

### Task 5: Verifica e rilascio
- [ ] `npm test`, `npm run lint`, build; revisione finale; prova sul DB (vetrina ferro temporanea: crea, normalizza, controllo blocco); merge, push, deploy, memoria + PRD.
