# QR della commessa, etichette e certificati — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ogni commessa ha un QR che porta alla sua pagina di Produzione, stampabile come etichetta e timbrato su ogni PDF della commessa aperto in WinStudio, più una sezione per certificati e file di lavorazione.

**Architecture:** la logica pura (indirizzi, ritorno dopo il login, posizione del QR) sta in `lib/qr-commessa.ts`. La timbratura dei PDF avviene nel browser con `pdf-lib`, in `lib/qr-pdf.ts`, solo sulla copia mostrata da `DialogVisualizzatore`: gli originali non si toccano mai. L'etichetta è una pagina del gruppo `(print)` che lascia il formato della carta alla stampante.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Supabase Storage (`commesse-docs`), `pdf-lib` (già presente), `qrcode` (nuova), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-qr-commessa-design.md`

## Global Constraints

- Il QR contiene `{origin}/produzione/{commessaId}`: niente token e niente pagina pubblica.
- Gli originali in archivio non si modificano mai: il QR esiste solo nella copia mostrata nel visualizzatore.
- Nessun QR in `FirmaConferma`, negli ordini di magazzino senza commessa, né in un PDF che viene generato, archiviato o inviato.
- Cliente sempre "Nome Cognome" (`cliente_nome` così com'è salvato, mai invertito).
- Testi dell'interfaccia in italiano; ogni sottopagina ha `PulsanteIndietro`.
- Limite file 20 MB (`LIMITE_BYTE_DOCUMENTO`), come oggi.
- `npm run lint` resta a zero; `npx vitest run` verde.

## Review Focus

1. **PDF con pagine ruotate (`/Rotate` 90/180/270) o crop box spostato**, cioè disegni scansionati: il QR deve restare dritto e in basso a destra *come si vede a video*. Test nel Task 4.
2. **PDF cifrato o danneggiato**: pdf-lib lancia un errore. Il documento si deve aprire comunque (originale) con un avviso, mai una finestra vuota. Test nel Task 4, gestione nel Task 5.
3. **`?da=` manipolato** (`//sito.it`, `https://…`, `/login`, `/\evil`): mai un redirect fuori dal gestionale né un loop sul login. Test nel Task 1.
4. **Commessa senza numero** (`numero_commessa` vuoto): etichetta e timbro mostrano "Commessa" invece di una stringa vuota. Test nel Task 1.
5. **File non PDF nel visualizzatore** (immagini, DXF): niente tentativo di timbratura. Immagini come oggi; i formati che il browser non apre si scaricano. Test nel Task 5 (`isPdf`).

---

### Task 1: Logica pura del QR e dipendenza `qrcode`

**Files:**
- Create: `lib/qr-commessa.ts`
- Test: `lib/qr-commessa.test.ts`
- Modify: `package.json` (`npm i qrcode` + `npm i -D @types/qrcode`)

**Interfaces:**
- Consumes: `posizioneSuPdf`, `BoxPdf`, `DisegnoFirma` da `lib/conferme-ordine.ts`
- Produces:
  - `urlQrCommessa(origin: string, commessaId: string): string`: toglie la `/` finale dall'origine
  - `etichettaCommessa(numero: string | null | undefined): string`: numero ripulito, oppure `'Commessa'`
  - `percorsoDopoLogin(da: string | null | undefined): string`: percorso interno sicuro, altrimenti `'/'`
  - `posizioneQrSuPagina(box: BoxPdf, rotazione: number, latoPt: number, marginePt: number): DisegnoFirma`
  - costanti `LATO_QR_PT = 48` (~17 mm), `MARGINE_QR_PT = 17` (~6 mm)

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
describe('urlQrCommessa', () => {
  it('compone l\'indirizzo della pagina di Produzione', () => {
    expect(urlQrCommessa('https://gestionale-infissi.vercel.app/', 'abc')).toBe('https://gestionale-infissi.vercel.app/produzione/abc')
  })
})
describe('etichettaCommessa', () => {
  it('usa il numero', () => expect(etichettaCommessa(' 45-2026 ')).toBe('45-2026'))
  it('senza numero scrive Commessa', () => {
    expect(etichettaCommessa('')).toBe('Commessa'); expect(etichettaCommessa(null)).toBe('Commessa')
  })
})
describe('percorsoDopoLogin', () => {
  it('accetta un percorso interno con query', () => expect(percorsoDopoLogin('/produzione/abc?x=1')).toBe('/produzione/abc?x=1'))
  it.each([null, '', 'https://evil.it', '//evil.it', '/\\evil.it', 'produzione', '/login', '/login?da=/x'])('rifiuta %s', (v) => {
    expect(percorsoDopoLogin(v)).toBe('/')
  })
})
describe('posizioneQrSuPagina', () => {
  const box = { x: 0, y: 0, width: 595, height: 842 }
  it('pagina dritta: angolo in basso a destra', () => {
    expect(posizioneQrSuPagina(box, 0, 48, 17)).toEqual({ x: 530, y: 17, width: 48, height: 48, rotate: 0 })
  })
  it('crop box spostato: si parte dal box', () => {
    const d = posizioneQrSuPagina({ x: 100, y: 50, width: 595, height: 842 }, 0, 48, 17)
    expect(d.x).toBe(630); expect(d.y).toBe(67)
  })
  it.each([90, 180, 270])('ruotata %i: il QR resta quadrato e dentro la pagina', (r) => {
    const d = posizioneQrSuPagina(box, r, 48, 17)
    expect(d.width).toBeCloseTo(48); expect(d.height).toBeCloseTo(48); expect(d.rotate).toBe(r)
    expect(d.x).toBeGreaterThanOrEqual(0); expect(d.x).toBeLessThanOrEqual(595)
    expect(d.y).toBeGreaterThanOrEqual(0); expect(d.y).toBeLessThanOrEqual(842)
  })
})
```

- [ ] **Step 2: Esegui, deve fallire.** Run: `npx vitest run lib/qr-commessa.test.ts`. Expected: FAIL (modulo mancante).
- [ ] **Step 3: Implementa.** `posizioneQrSuPagina` calcola le frazioni a video (larghezza e altezza viste si scambiano a 90/270) e le passa a `posizioneSuPdf`. `percorsoDopoLogin` accetta solo stringhe che iniziano con `/`, non con `//` né `/\`, e non con `/login`. Installa `qrcode` e `@types/qrcode`.
- [ ] **Step 4: Esegui, deve passare.** Stesso comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(qr): logica del QR della commessa`

### Task 2: Ritorno alla pagina dopo il login

**Files:**
- Modify: `proxy.ts:40-45` (redirect a `/login`)
- Modify: `app/(auth)/login/page.tsx` (dopo il login)

**Interfaces:**
- Consumes: `percorsoDopoLogin` (Task 1)

- [ ] **Step 1:** In `proxy.ts`, quando manda a `/login`, imposta `url.search = ''` e poi `url.searchParams.set('da', pathname + request.nextUrl.search)`, solo se `pathname !== '/'`.
- [ ] **Step 2:** In `login/page.tsx`, dopo un accesso riuscito, `window.location.href = percorsoDopoLogin(new URLSearchParams(window.location.search).get('da'))` al posto di `'/'`. Lettura nell'handler, non in render: niente `useSearchParams`, niente Suspense.
- [ ] **Step 3: Verifica.** `npx tsc --noEmit -p .` pulito. Poi `npm run build && npx next start -p 3130` e in una finestra anonima apri `http://localhost:3130/produzione/<id-reale>`. Atteso: URL `/login?da=%2Fproduzione%2F<id>`, e dopo l'accesso arrivi su `/produzione/<id>`.
- [ ] **Step 4: Commit** `feat(login): dopo l'accesso si torna alla pagina richiesta`

### Task 3: Stampa dell'etichetta QR

**Files:**
- Create: `app/(print)/produzione/[commessaId]/qr/page.tsx` (Server Component)
- Create: `components/produzione/StampaEtichetteQr.tsx` (Client: scelta modalità + `window.print()`)
- Modify: `components/produzione/ProduzioneCommessa.tsx:316` (pulsante "Stampa QR" accanto al titolo, `Link` a `/produzione/{id}/qr`, icona `QrCode` di lucide)

**Interfaces:**
- Consumes: `urlQrCommessa`, `etichettaCommessa` (Task 1); `getCommessaProduzione(id)` da `actions/produzione.ts`; `requireAccesso('produzione')` da `lib/permessi`
- Produces: rotta `/produzione/{commessaId}/qr`

- [ ] **Step 1:** La pagina chiama `requireAccesso('produzione')` e `getCommessaProduzione`, con `notFound()` se manca. Genera l'SVG con `QRCode.toString(urlQrCommessa(process.env.NEXT_PUBLIC_APP_URL ?? '', id), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })` e passa `svg`, `numero` e `cliente` al client.
- [ ] **Step 2:** `StampaEtichetteQr` ha una barra (nascosta in stampa con `print:hidden`) con `PulsanteIndietro` verso `/produzione/{id}`, una scelta tra "Etichetta singola" / "Foglio A4 da ritagliare", la grandezza (piccola 40 mm / media 60 mm) solo per l'A4, e il pulsante "Stampa".
  - Singola: `<style>@page { margin: 0 }</style>` (senza `size`). Un solo blocco a tutta pagina: QR a `min(70vmin, 70vh)`, sotto numero (grassetto) e cliente, con font in `vmin`.
  - A4: `@page { size: A4; margin: 8mm }`. Griglia `repeat(auto-fill, <lato>)` che riempie un foglio, bordo tratteggiato grigio chiaro come guida di taglio, QR più numero e cliente in ogni cella.
- [ ] **Step 3: Verifica.** Build e start in locale, apri `/produzione/<id>/qr`, anteprima di stampa del browser in A4 e in un formato etichetta (es. 62×29 mm). Atteso: la singola riempie la carta senza uscire; l'A4 ha la griglia piena; il QR letto col telefono apre `/produzione/<id>`.
- [ ] **Step 4: Commit** `feat(produzione): stampa dell'etichetta QR della commessa`

### Task 4: Timbratura del QR sul PDF

**Files:**
- Create: `lib/qr-pdf.ts`
- Test: `lib/qr-pdf.test.ts`

**Interfaces:**
- Consumes: `posizioneQrSuPagina`, `LATO_QR_PT`, `MARGINE_QR_PT` (Task 1)
- Produces:
  - `type QrDocumento = { url: string; numero: string }`
  - `timbraQrSuPdf(pdf: ArrayBuffer, qr: QrDocumento): Promise<Uint8Array>`: lancia un errore se il PDF non si apre (cifrato o danneggiato)

- [ ] **Step 1: Scrivi i test che falliscono.** Crea in memoria con pdf-lib un PDF di 2 pagine, la seconda con `setRotation(degrees(90))`.

```ts
it('mette un QR su ogni pagina e non cambia il numero di pagine', async () => {
  const out = await timbraQrSuPdf(pdfDiProva, { url: 'https://x/produzione/a', numero: '45-2026' })
  const doc = await PDFDocument.load(out)
  expect(doc.getPageCount()).toBe(2)
  for (const p of doc.getPages()) expect(p.node.Resources()?.lookup(PDFName.of('XObject'))).toBeDefined()
})
it('non tocca il PDF di partenza', async () => { /* copia dei byte prima e dopo: uguali */ })
it('rifiuta un file che non e\' un PDF', async () => {
  await expect(timbraQrSuPdf(new TextEncoder().encode('ciao').buffer, qr)).rejects.toThrow()
})
```

- [ ] **Step 2: Esegui, deve fallire.** Run: `npx vitest run lib/qr-pdf.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementa.** `PDFDocument.load(pdf.slice(0))`, senza `ignoreEncryption`: un PDF cifrato deve lanciare. PNG da `QRCode.toDataURL(qr.url, { margin: 1, width: 256 })`, poi `embedPng`. Per ogni pagina usa `getCropBox()`, `getRotation().angle` e `posizioneQrSuPagina(...)`, quindi `drawImage` con `rotate: degrees(d.rotate)`. Sotto il QR, nella stessa rotazione, scrivi `qr.numero` in Helvetica 6 pt su un rettangolo bianco. Restituisci `doc.save()` copiato in un nuovo `Uint8Array`, come in `lib/produzione-allegati-pdf.ts`.
- [ ] **Step 4: Esegui, deve passare.** Stesso comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(qr): QR della commessa timbrato su ogni pagina del PDF`

### Task 5: Visualizzatore col QR, in Produzione e nel contabile

**Files:**
- Modify: `components/produzione/DialogVisualizzatore.tsx`
- Create: `lib/tipo-file.ts` + `lib/tipo-file.test.ts` (`isPdf`, `siApreNelBrowser`)
- Modify (passano `qr`): `components/produzione/DocumentiProduzione.tsx`, `components/produzione/ProduzioneCommessa.tsx:482`, `components/produzione/AllegatiOrdine.tsx` (solo se l'ordine ha `commessa_id`), `components/produzione/FileFornitoreOrdine.tsx` (`apri` passa dal visualizzatore invece di `window.open`, col QR solo se c'è la commessa), `components/commesse/DialogDocumenti.tsx` ("Visualizza" apre il visualizzatore invece del link in una scheda nuova; "Condividi" resta sull'URL firmato)
- NON toccare: `FirmaConferma.tsx`, `usePdfOrdine.tsx`, `ElencoOrdini.tsx` per gli ordini di magazzino

**Interfaces:**
- Consumes: `timbraQrSuPdf`, `QrDocumento` (Task 4); `urlQrCommessa`, `etichettaCommessa` (Task 1)
- Produces: `DialogVisualizzatore` props `{ url: string | null; nome: string; onClose: () => void; qr?: QrDocumento }`; `isPdf(nome: string, contentType?: string | null): boolean`; `siApreNelBrowser(nome: string): boolean` (pdf, jpg, jpeg, png, webp, gif, txt)

- [ ] **Step 1: Test che falliscono per `lib/tipo-file.ts`.** `isPdf('Disegno.PDF')` → true; `isPdf('x.dxf')` → false; `isPdf('senza-estensione', 'application/pdf')` → true; `siApreNelBrowser('pezzo.dxf')` → false; `siApreNelBrowser('foto.jpg')` → true.
- [ ] **Step 2:** Esegui `npx vitest run lib/tipo-file.test.ts`. Expected: FAIL. Implementa, riesegui. Expected: PASS.
- [ ] **Step 3: `DialogVisualizzatore`.** Con `qr` e `isPdf(nome)`: `fetch(url)`, poi `arrayBuffer`, `timbraQrSuPdf`, `new Blob([...], { type: 'application/pdf' })` e `URL.createObjectURL`. Mostra "Aggiunta del QR…" finché non è pronto. Se fallisce, mostra l'URL originale con `toast.warning('Documento aperto senza QR: il PDF è protetto o non leggibile')`. Revoca il blob alla chiusura e a ogni cambio di `url`. Lo stato derivato non va impostato in un effect sincrono (regola `react-hooks/set-state-in-effect`): imposta lo stato solo nei callback della promessa, con un flag di annullamento.
- [ ] **Step 4: Collega i chiamanti** elencati sopra. Il QR si costruisce come `{ url: urlQrCommessa(window.location.origin, commessaId), numero: etichettaCommessa(numeroCommessa) }`. Dove il componente non ha il numero, aggiungi la prop `numeroCommessa` dal genitore (`ProduzioneCommessa` ha `commessa.numero_commessa`; `DialogDocumenti` la riceve da `TabellaCommesse`).
- [ ] **Step 5: Verifica.** `npx tsc --noEmit -p .`, `npm run lint`, `npx vitest run`. Poi build e start in locale: apri un disegno PDF di una commessa vera in Produzione e dal contabile. Atteso: QR in basso a destra su ogni pagina e numero leggibile; "Apri a schermo intero" e la stampa lo mantengono. Apri una conferma da firmare in `FirmaConferma`: atteso nessun QR.
- [ ] **Step 6: Commit** `feat(produzione): QR della commessa sui PDF aperti in WinStudio`

### Task 6: Certificati e file di lavorazione

**Files:**
- Modify: `types/produzione.ts:42-51` (`TIPI_DOCUMENTO_PRODUZIONE`)
- Create: `components/produzione/CertificatiLavorazione.tsx`
- Modify: `components/produzione/DocumentiProduzione.tsx` (esclude i due tipi nuovi dall'elenco e dal selettore)
- Modify: `components/produzione/ProduzioneCommessa.tsx` (monta il riquadro sotto i documenti)
- Test: `lib/tipo-file.test.ts` (se serve un caso in più)

**Interfaces:**
- Consumes: `caricaDocumentoCommessa(file, nome, commessaId, tipo)` da `lib/upload-documento.ts`; `getDocumentoSignedUrl`, `deleteDocumentoProduzione` da `actions/produzione-documenti.ts`; `DialogVisualizzatore` + `qr` e `siApreNelBrowser` (Task 5)
- Produces: tipi `'certificato'` (label "Certificato") e `'file_lavorazione'` (label "File di lavorazione"); `export const TIPI_CERTIFICATI_LAVORAZIONE = ['certificato', 'file_lavorazione']`

- [ ] **Step 1:** Aggiungi i due tipi in coda a `TIPI_DOCUMENTO_PRODUZIONE` e la costante. Così finiscono automaticamente nel filtro produzione (`TIPI_DOCUMENTO_PRODUZIONE_VALUES`) e fuori dal contabile (`FILTRO_TIPI_PRODUZIONE`): controlla che `FILTRO_TIPI_PRODUZIONE` in `actions/commesse.ts` derivi dalla stessa lista, altrimenti aggiungili lì.
- [ ] **Step 2:** `CertificatiLavorazione({ commessaId, numeroCommessa, documenti })` mostra due gruppi (Certificati, File di lavorazione), ognuno col suo pulsante "Carica" (`<label htmlFor>` + `<input type="file" multiple className="sr-only">` **senza** `accept`). Carica in sequenza con `caricaDocumentoCommessa` e chiama `router.refresh()`. Per aprire: se `siApreNelBrowser(nome)` usa il visualizzatore col QR, altrimenti scarica (`<a href={signedUrl} download={nome}>`, URL chiesto al click). Elimina con conferma.
- [ ] **Step 3:** In `DocumentiProduzione` filtra fuori `TIPI_CERTIFICATI_LAVORAZIONE` sia dall'elenco sia dalle opzioni del selettore.
- [ ] **Step 4: Verifica.** tsc, lint, vitest. Poi in locale carica un PDF certificato, un DXF e un file > 4,5 MB su una commessa. Atteso: compaiono nel riquadro nuovo e non in quello vecchio né nel contabile; il DXF si scarica; il PDF si apre col QR.
- [ ] **Step 5: Commit** `feat(produzione): certificati e file di lavorazione nella commessa`

---

## Consegna

Dopo il Task 3, il Task 5 e il Task 6: merge su `master`, push (Vercel pubblica da solo), verifica sul sito vero, eliminazione del branch. Poi aggiorna PRD e memoria (`project_produzione.md`).
