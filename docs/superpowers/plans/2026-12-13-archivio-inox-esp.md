# Archivio articoli inox collegato a ESP — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un archivio inox (profili, accessori, vetri) che sostituisce il Listino inox, con i codici ESP proposti e confermati e i prezzi letti da ESP su richiesta.

**Architecture:** Tabella `inox_articoli`; due moduli puri (`lib/inox/esp.ts` legge le descrizioni dei tubolari e converte i prezzi, `lib/inox/archivio.ts` produce il `ListinoInox` dall'archivio); action in `actions/inox-archivio.ts` che usano `getPrezzoLive` del Magazzino; `getListinoInox` costruisce il listino dall'archivio, così progetti, editor e calcolo non cambiano forma.

**Tech Stack:** Next.js 16 server actions, Supabase (RLS), React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-archivio-inox-esp-design.md`

## Global Constraints

- Motore `lib/inox/motore/*` intatto; calcolo prezzo vetrina e trasferimento invariati.
- Tabella con `organization_id DEFAULT get_user_organization_id()`, RLS, policy `org_access` (come `inox_*`); migrazione applicata con `supabase db query --linked -f`, mai `db push`.
- Prezzi ESP solo tramite `getPrezzoLive(codice, reparto)` di `actions/magazzino.ts`; mai scrivere su `catalogo_articoli`.
- Un codice `proposto` non dà mai prezzo; un errore ESP non azzera mai il prezzo precedente.
- I progetti cambiano prezzi solo con «Aggiorna prezzi dall'archivio».
- Lint a zero, elenchi mai tagliati, pulsanti `h-11`, testi in italiano.

## Review Focus

1. Descrizioni ESP con virgola decimale e misure senza spessore (`25X15X1,5MM`, `40X40MM`): proposta giusta o nessuna proposta, mai un tubo sbagliato (test Task 2).
2. Lo stesso tubo+finitura con due codici nel catalogo (es. duplicato `_PVC`): una sola proposta, mai due righe per lo stesso tubo (vincolo unico + test).
3. Aggiornamento di 50 articoli con ESP lento o giù: l'interfaccia resta usabile, gli errori segnati riga per riga, nessun prezzo azzerato.
4. Progetto creato prima dell'archivio (listino senza `spessori`, vetri del vecchio elenco): si apre, il vetro scelto resta, lo spessore viene dal motore.
5. «Aggiorna prezzi dall'archivio» con un tubo il cui codice è tornato «proposto» o è stato tolto: il progetto torna a €/kg per quel tubo, senza tenere un €/m vecchio.

---

### Task 1: Tabella e tipi

**Files:** Create `supabase/migrations/20261213100000_inox_articoli.sql`; Modify `types/inox.ts`

**Interfaces — Produces:**
- `type TipoArticoloInox = 'profilo' | 'accessorio' | 'vetro'`, `type StatoCodice = 'proposto' | 'confermato'`
- `interface ArticoloInox { id; tipo; codice: string|null /* codice articolo mostrato */; codice_esp: string|null /* collegamento ESP */; reparto_esp: number|null; stato_codice: StatoCodice|null; tubo: string|null; finitura: Finitura|null; descrizione: string; immagine_url: string|null; um_esp: string|null; lunghezza_barra_mm: number|null; prezzo_esp: number|null; prezzo_at: string|null; prezzo_errore: boolean; costo_manuale: number|null; spessore: number|null; q: number|null; m: ModoAccessorio|null; ordine: number }`
- `ListinoInox` gains `spessori?: Record<string, number>` (mm per tipo di vetro).
- SQL: unique `(organization_id, tubo, finitura) WHERE tipo='profilo'`; check `tipo in (...)`, `stato_codice in (...)`; index `(organization_id, tipo, ordine)`.

- [ ] Scrivere migrazione e tipi; `npx tsc --noEmit -p .` → nessun output.
- [ ] Applicare: `supabase db query --linked -f supabase/migrations/20261213100000_inox_articoli.sql`; verificare colonne e policy con una query su `information_schema`/`pg_policies`.
- [ ] Commit `feat(inox): tabella dell'archivio articoli`.

### Task 2: Lettura dei tubolari ESP (puro)

**Files:** Create `lib/inox/esp.ts`, `lib/inox/esp.test.ts`

**Interfaces — Produces:**
- `leggiTubolare(descrizione: string): { forma: 'quadro'|'rettangolo'; a: number; b: number; s: number; finitura: Finitura; lunghezzaMm: number } | null` — `null` per tondi, lucidi, senza spessore, testo non riconosciuto.
- `tuboDelMotore(t): string | null` — chiave `E.CAT` (`"40x40x2"`, `"25x15x1.5"`, lato lungo prima) se esiste.
- `costoAlMetro(prezzo: number|null, um: string|null, lunghezzaMm: number|null): number|null` — `BR`: prezzo ÷ (lunghezza/1000, default 6000); `ML`: prezzo; altro/null → null.
- `proposteTubi(catalogo: {codice; descrizione; reparto}[], esistenti: {tubo; finitura}[]): { tubo; finitura; codice; reparto; lunghezzaMm; descrizione }[]` — una per tubo+finitura (il primo codice in ordine alfabetico, escluso `_PVC`), salta quelli già in archivio.

- [ ] Test che falliscono:

```ts
expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.')).toEqual({ forma: 'quadro', a: 20, b: 20, s: 2, finitura: 'grezzo', lunghezzaMm: 6000 })
expect(leggiTubolare('TUBOLARE RETTANGOLO INOX AISI 304 SATINATO 25X15X1,5MM. LUNGHEZZA 6000MM.')).toMatchObject({ a: 25, b: 15, s: 1.5, finitura: 'sat' })
expect(leggiTubolare('TUBOLARE TONDO INOX AISI 304 SATINATO DIAMETRO 42X1,5MM. LUNGHEZZA 6000MM.')).toBeNull()
expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 LUCIDO 20X20X1,5MM. LUNGHEZZA 6000MM.')).toBeNull()
expect(leggiTubolare('TUBOLARE QUADRO INOX AISI 304 GREZZO 40X40MM.')).toBeNull()
expect(tuboDelMotore({ forma: 'rettangolo', a: 15, b: 25, s: 1.5, finitura: 'sat', lunghezzaMm: 6000 })).toBe('25x15x1.5')
expect(tuboDelMotore({ forma: 'quadro', a: 13, b: 13, s: 1, finitura: 'sat', lunghezzaMm: 6000 })).toBeNull()
expect(costoAlMetro(48, 'BR', 6000)).toBe(8); expect(costoAlMetro(48, 'BR', null)).toBe(8)
expect(costoAlMetro(7.5, 'ML', 6000)).toBe(7.5); expect(costoAlMetro(null, 'BR', 6000)).toBeNull(); expect(costoAlMetro(5, 'PZ', null)).toBeNull()
// proposte: duplicati e già esistenti
const cat = [
  { codice: 'AI4TQ202_PVC', descrizione: 'TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
  { codice: 'AI4TQ202', descrizione: 'TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
  { codice: 'AI4TQS202', descrizione: 'TUBOLARE QUADRO INOX AISI 304 SATINATO 20X20X2MM. LUNGHEZZA 6000MM.', reparto: 5 },
]
expect(proposteTubi(cat, []).map(p => p.codice)).toEqual(['AI4TQ202', 'AI4TQS202'])
expect(proposteTubi(cat, [{ tubo: '20x20x2', finitura: 'sat' }]).map(p => p.codice)).toEqual(['AI4TQ202'])
```

- [ ] `npx vitest run lib/inox/esp` → FAIL; implementare; → PASS.
- [ ] Commit `feat(inox): lettura dei tubolari ESP e prezzo al metro`.

### Task 3: Listino dall'archivio (puro)

**Files:** Create `lib/inox/archivio.ts`, `lib/inox/archivio.test.ts`

**Interfaces — Produces:**
- `type ImpostazioniInox = Pick<ListinoInox, 'cut'> & { kg: PrezziProgetto['kg']; gasket: number }`
- `costoArticolo(a: ArticoloInox): number | null` — `costo_manuale` se valorizzato; altrimenti se `stato_codice === 'confermato'`: per profili `costoAlMetro(prezzo_esp, um_esp, lunghezza_barra_mm)`, per accessori `prezzo_esp`; altrimenti null.
- `listinoDaArchivio(imp: ImpostazioniInox, articoli: ArticoloInox[]): ListinoInox` — `prices.kg`, `prices.gasket`, `cut` da `imp`; `prices.over` solo dai profili con costo; `acc` dagli accessori in ordine (`{ c: codice ?? codice_esp ?? '', d, q: q ?? 1, m: m ?? 'v', p: costo ?? 0 }`); `vetri`/`spessori` dai vetri.
- `articoliDaListino(l: ListinoInox): Omit<ArticoloInox, 'id'>[]` — passaggio iniziale: `over` → profili senza codice con `costo_manuale`; `acc` → accessori (`costo_manuale = p`, `codice = c || null`, `codice_esp = null`: il codice del vecchio listino non è un collegamento ESP verificato); vetri del vecchio listino → vetri con spessore dal motore.
- `impostazioniDaListino(l: ListinoInox): ImpostazioniInox`.

- [ ] Test che falliscono:

```ts
const base = { id: 'x', codice: null, codice_esp: null, reparto_esp: null, stato_codice: null, tubo: null, finitura: null, descrizione: '', immagine_url: null, um_esp: null, lunghezza_barra_mm: null, prezzo_esp: null, prezzo_at: null, prezzo_errore: false, costo_manuale: null, spessore: null, q: null, m: null, ordine: 0 } as ArticoloInox
const prof = (o: Partial<ArticoloInox>) => ({ ...base, tipo: 'profilo', tubo: '40x40x2', finitura: 'sat', ...o }) as ArticoloInox
expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'proposto', prezzo_esp: 48, um_esp: 'BR' }))).toBeNull()
expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', lunghezza_barra_mm: 6000 }))).toBe(8)
expect(costoArticolo(prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', costo_manuale: 9 }))).toBe(9)
const l = listinoDaArchivio(impostazioniDaListino(listinoIniziale()), [
  prof({ codice_esp: 'A', stato_codice: 'confermato', prezzo_esp: 48, um_esp: 'BR', lunghezza_barra_mm: 6000 }),
  prof({ tubo: '20x20x2', codice_esp: 'B', stato_codice: 'proposto', prezzo_esp: 30, um_esp: 'BR' }),
  { ...base, tipo: 'accessorio', descrizione: 'Cerniera', codice_esp: 'ACP 5007', stato_codice: 'confermato', prezzo_esp: 12.5, q: 2, m: 'a' } as ArticoloInox,
  { ...base, tipo: 'vetro', descrizione: '55.1', spessore: 11.52, costo_manuale: 52 } as ArticoloInox,
])
expect(l.prices.over).toEqual({ '40x40x2|sat': 8 })   // il proposto non entra
expect(l.acc).toEqual([{ c: 'ACP 5007', d: 'Cerniera', q: 2, m: 'a', p: 12.5 }])
expect(ritornoCodici(vecchio)).toEqual(vecchio.acc.map(a => a.c))  // helper locale: listinoDaArchivio(articoliDaListino(...)).acc.map(a => a.c)
expect(l.vetri).toEqual({ '55.1': 52 }); expect(l.spessori).toEqual({ '55.1': 11.52 })
// passaggio dal listino vecchio e ritorno: stessi prezzi
const vecchio = listinoIniziale(); vecchio.prices.over['40x40x2|sat'] = 9.8
const ritorno = listinoDaArchivio(impostazioniDaListino(vecchio), articoliDaListino(vecchio).map((a, i) => ({ ...a, id: String(i) }) as ArticoloInox))
expect(ritorno.prices.over).toEqual(vecchio.prices.over)
expect(ritorno.acc.map(a => a.p)).toEqual(vecchio.acc.map(a => a.p))
expect(ritorno.vetri).toEqual(vecchio.vetri)
```

- [ ] `npx vitest run lib/inox/archivio` → FAIL; implementare; → PASS.
- [ ] Review Focus 5: test che `applicaListino(progetto con over vecchio '20x20x2|sat', listino senza quella chiave)` non tiene il vecchio €/m **dell'archivio**… → regola: in `aggiornaPrezziDalListino` (azione), gli `over` del progetto che venivano dal listino precedente si tolgono; quelli scritti nella vetrina restano (I2 della revisione precedente). Implementare `overDaTenere(vecchioListino, progettoOver)` puro: tiene solo le chiavi il cui valore differisce dal vecchio listino. Test:

```ts
expect(overDaTenere({ 'a|sat': 8, 'b|sat': 5 }, { 'a|sat': 8, 'b|sat': 6, 'c|sat': 7 })).toEqual({ 'b|sat': 6, 'c|sat': 7 })
```

- [ ] Commit `feat(inox): listino costruito dall'archivio`.

### Task 4: Action dell'archivio

**Files:** Create `actions/inox-archivio.ts`; Modify `actions/inox.ts` (`getListinoInox`, `salvaListinoInox`, `aggiornaPrezziDalListino`)

**Interfaces — Produces** (tutte `requireAccesso('rilievo')`, scrittura dove modificano, filtro `organization_id`, ritorno `{errore}`):
- `getArchivioInox(): Esito<{ articoli: ArticoloInox[]; impostazioni: ImpostazioniInox }>` — se l'organizzazione non ha articoli, li crea con `articoliDaListino` dal listino salvato (una volta).
- `salvaImpostazioniInox(imp)`, `aggiungiArticoloInox(a)`, `modificaArticoloInox(id, campi)`, `eliminaArticoloInox(id)`
- `proponiCodiciEsp(): Esito<{ aggiunte: number }>` — legge con `selectAll` i tubolari di `catalogo_articoli` reparto 5, `proposteTubi`, inserisce righe `stato_codice='proposto'` con descrizione, immagine, um, lunghezza.
- `confermaCodiceInox(id, conferma: boolean)` — conferma, o toglie codice e prezzo.
- `cercaCatalogoEspInox(testo: string, pagina: number): Esito<{ righe: {codice; descrizione; um; reparto; immagine_url}[]; totale: number }>` — codice o descrizione, tutti i reparti, pagine da 60.
- `collegaCodiceInox(id, codice)` — assegna un codice dal catalogo (confermato, perché scelto a mano), prende descrizione/immagine/um/reparto.
- `aggiornaPrezzoArticoloInox(id): Esito<{ articolo: ArticoloInox }>` — `getPrezzoLive(codice, reparto)`; se prezzo numerico: `prezzo_esp`, `prezzo_at = fetched_at`, `prezzo_errore=false`, rinfresca immagine/um da `catalogo_articoli`; se null/errore: solo `prezzo_errore=true`.
- `getListinoInox()` ora = `listinoDaArchivio(impostazioni, articoli)`; `salvaListinoInox` salva solo impostazioni; `aggiornaPrezziDalListino` usa `overDaTenere(listinoVecchioDelProgetto.prices.over, vetrina.prices.over)` prima di `applicaListino`.

- [ ] Implementare; `npx tsc --noEmit -p . && npx eslint actions/inox-archivio.ts actions/inox.ts` → nessun output.
- [ ] `npx vitest run lib/inox` → tutti verdi.
- [ ] Commit `feat(inox): action dell'archivio e prezzi da ESP`.

### Task 5: Schermata Archivio inox

**Files:** Create `components/inox/archivio/ArchivioInox.tsx`, `TabellaProfili.tsx`, `TabellaAccessori.tsx`, `TabellaVetri.tsx`, `CercaEsp.tsx`, `AggiornaPrezziEsp.tsx`; Modify `components/rilievo/ImpostazioniRilievo.tsx` (scheda «Archivio inox» al posto di «Listino inox»); Delete `components/inox/ListinoInox.tsx` (sposta `MODI_ACCESSORIO` in `components/inox/archivio/modi.ts` e aggiorna gli import).

- [ ] `ArchivioInox`: carica `getArchivioInox`, tre schede, pulsante «Aggiorna prezzi da ESP».
- [ ] `TabellaProfili`: righe tubo, finitura, codice (✓ confermato / «da confermare» con Conferma e Scarta), descrizione, miniatura, €/barra, €/m, data, stato errore; costo manuale facoltativo; «Aggiorna» per riga; «Proponi codici da ESP»; «Aggiungi profilo» (tubo con `SceltaTubo` + finitura); €/kg satinato e grezzo in fondo. Filtro «solo da confermare».
- [ ] `TabellaAccessori`: righe con codice, descrizione, foto, prezzo (ESP o manuale), q, per; «Cerca in ESP» (`CercaEsp`) o «Riga a mano»; elimina.
- [ ] `TabellaVetri`: nome, spessore, €/m², codice facoltativo; guarnizione €/m in fondo; taglio barre nelle impostazioni (sezione richiudibile).
- [ ] `AggiornaPrezziEsp`: articoli con codice confermato, 3 chiamate alla volta, avanzamento «12 di 40», errori contati, pulsante Ferma; la tabella si aggiorna riga per riga.
- [ ] `npx tsc --noEmit -p . && npx eslint components/inox components/rilievo` → nessun output.
- [ ] Commit `feat(inox): schermata archivio inox`.

### Task 6: Editor e progetti sull'archivio

**Files:** Modify `components/inox/editor/SceltaVetri.tsx`, `ElencoAccessori.tsx`, `components/inox/SchedaProgettoInox.tsx` (testo pulsante), `lib/inox/listino.ts` (`applicaListino` usa `spessori` se presente)

- [ ] `SceltaVetri`: tipi = chiavi di `listino.vetri` (più il tipo attuale del progetto se mancante, più «Altro»); spessore da `listino.spessori[tipo]` ?? motore.
- [ ] `ElencoAccessori`: «Aggiungi dall'archivio».
- [ ] Pulsante «Aggiorna prezzi dall'archivio» con testo di conferma aggiornato.
- [ ] Test in `listino.test.ts`: `applicaListino` con `spessori` imposta lo spessore del vetro; senza `spessori` lo lascia (Review Focus 4).
- [ ] `npx vitest run lib/inox` verdi; tsc/eslint puliti; commit `feat(inox): editor e progetti con l'archivio`.

### Task 7: Verifica

- [ ] `npm test`, `npm run lint`, `RESEND_API_KEY=x npm run build` verdi.
- [ ] Memoria e PRD aggiornati.
