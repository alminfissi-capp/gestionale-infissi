// Lettura di un articolo dal CRM Edilsider: porting di ESP-Backend/scraper.js (stesse regole e attese).
// Differenze: browser Edge di Windows; sessione e preventivo di prova tenuti dal PC (stato.json), niente crm_sessions.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import pw from 'playwright-core'
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core'
import { codicePerCRM, paginaDiLogin, parseNumero, type RisultatoEsp } from '../../lib/esp/lettore-regole.ts'

const BASE_URL = 'https://crm.edilsiderspa.it'
const BASE_IMG = BASE_URL + '/esp/'
const CLIENTE_ID = '85009'
// Strategia A (solocod=1) funziona solo per il reparto 3 (ACCESSORI)
const REPARTI_CON_SOLOCOD = new Set([3])

export interface OpzioniScraper {
  utente: string
  password: string
  pin: string
  fileStato: string
  log: (m: string) => void
  /** Solo per le prove: browser diverso da Edge */
  canale?: string
}

export function creaScraper(o: OpzioniScraper) {
  let browser: Browser | null = null
  let context: BrowserContext | null = null
  let page: Page | null = null
  let pronto = false
  let nOrdine = leggiNOrdine()
  // Un solo avvio alla volta (come l'initPromise dello scraper originale)
  let avvio: Promise<Page> | null = null
  // Ultimo login non riuscito: il lettore smette di prendere richieste e lascia lavorare la riserva
  let loginFallitoAt: number | null = null

  function leggiNOrdine(): string {
    try { return existsSync(o.fileStato) ? String(JSON.parse(readFileSync(o.fileStato, 'utf8')).nOrdine ?? '0') : '0' } catch { return '0' }
  }
  function salvaNOrdine(): void {
    try { writeFileSync(o.fileStato, JSON.stringify({ nOrdine })) } catch { /* non blocca */ }
  }
  const nOrdineDaPagina = (p: Page) => p.evaluate(() => {
    const m = document.body.innerHTML.match(/nOrdine\s*=\s*(\d{6,})/)
    return m ? m[1] : null
  })

  // Riapre il preventivo di prova salvato (o ne crea uno nuovo se non esiste piu')
  async function navigaAlPreventivo(p: Page, salvato: string | null): Promise<boolean> {
    const target = salvato || '0'
    await p.goto(`${BASE_URL}/esp/ordine.asp?tipo_ord_prev=3&nOrdine=${target}`, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {})
    if ((await p.locator('#thSearchArticolo').count().catch(() => 0)) > 0) {
      const ex = await nOrdineDaPagina(p)
      if (ex) {
        nOrdine = ex
        o.log(ex === target ? `[NORD] Preventivo riaperto: ${nOrdine}` : `[NORD] Preventivo ${target} non trovato, nuovo: ${nOrdine}`)
      }
      salvaNOrdine()
      return true
    }
    if (target !== '0') {
      o.log(`[NORD] Preventivo ${target} cancellato, creo nuovo...`)
      await p.goto(`${BASE_URL}/esp/ordine.asp?tipo_ord_prev=3&nOrdine=0`, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {})
      const ex = await nOrdineDaPagina(p)
      if (ex) { nOrdine = ex; salvaNOrdine(); o.log(`[NORD] Nuovo preventivo: ${nOrdine}`) }
    }
    return p.url().includes('/esp/')
  }

  async function avvia(): Promise<Page> {
    try {
      const p = await accedi()
      loginFallitoAt = null
      return p
    } catch (e) {
      loginFallitoAt = Date.now()
      await chiudiBrowser()
      throw e
    }
  }

  async function accedi(): Promise<Page> {
    o.log('Avvio il browser e faccio il login a Edilsider...')
    await chiudiBrowser()
    browser = await pw.chromium.launch({ channel: o.canale ?? 'msedge', headless: true })
    context = await browser.newContext()
    page = await context.newPage()
    await page.goto(BASE_URL + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('#userid', { state: 'visible', timeout: 30000 })
    await page.fill('#userid', o.utente)
    await page.fill('#password', o.password)
    if (o.pin && (await page.locator('#pin').count()) > 0) await page.fill('#pin', o.pin)
    try {
      await Promise.all([page.waitForNavigation({ timeout: 25000 }), page.selectOption('#tipoUtente', '1')])
    } catch { /* come lo scraper: la navigazione puo' non arrivare */ }
    // La scelta di «Cliente» non sempre invia il modulo: se si e' ancora al login lo si invia come il pulsante
    if ((await page.locator('#loginInput').count()) > 0 && (await page.locator('#userid').count()) > 0 && paginaDiLogin(page.url())) {
      await page.fill('#userid', o.utente)
      await page.fill('#password', o.password)
      if (o.pin && (await page.locator('#pin').count()) > 0) await page.fill('#pin', o.pin)
      await page.evaluate(() => { (document.getElementById('tipoUtente') as HTMLSelectElement).value = '1' })
      await Promise.all([
        page.waitForNavigation({ timeout: 25000 }).catch(() => {}),
        page.evaluate(() => (document.getElementById('loginInput') as HTMLFormElement).submit()),
      ])
    }
    await navigaAlPreventivo(page, nOrdine === '0' ? null : nOrdine)
    // Dentro davvero solo se si vede il campo di ricerca del preventivo (non basta un indirizzo sotto /esp/)
    if (paginaDiLogin(page.url()) || (await page.locator('#thSearchArticolo').count()) === 0) {
      throw new Error('Login Edilsider non riuscito: controlla utente e password (reinstalla per cambiarli)')
    }
    pronto = true
    o.log('Browser pronto.')
    return page
  }

  async function pagina(): Promise<Page> {
    if (browser && !browser.isConnected()) pronto = false
    if (page && page.isClosed()) pronto = false
    if (pronto && page) return page
    avvio ??= avvia().finally(() => { avvio = null })
    return avvio
  }

  async function chiudi(): Promise<void> {
    if (avvio) await avvio.catch(() => {})
    await chiudiBrowser()
  }

  async function chiudiBrowser(): Promise<void> {
    pronto = false
    const b = browser
    browser = null; context = null; page = null
    if (b) await b.close().catch(() => {})
  }

  async function cercaRiga(pg: Page, query: string, reparto: number | null, riprovato = false): Promise<Locator | null> {
    const safe = query.replace(/"/g, '').replace(/'/g, '')

    if (reparto && REPARTI_CON_SOLOCOD.has(reparto)) {
      const url = `${BASE_URL}/esp/ordine.asp?tipo_ord_prev=3&modalita=&nOrdine=${nOrdine}` +
        `&reparto=${reparto}&gruppo=0&sottogruppo=0&ricerca=${encodeURIComponent(query)}` +
        `&solocod=1&utente=${CLIENTE_ID}&cliente=${CLIENTE_ID}&solo_disponibili=0&inizio=0&fine=50`
      await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 })
      if (paginaDiLogin(pg.url()) && !riprovato) {
        o.log('[SESSION] Sessione scaduta, ri-login...')
        pronto = false
        return cercaRiga(await pagina(), query, reparto, true)
      }
      const perAttr = pg.locator(`tr.riga-articolo[data-codice="${safe}"]`)
      if (await perAttr.count() > 0) return perAttr.first()
      const termini = query.split(/\||\s+/).filter(t => t.trim().length > 2)
      if (termini.length > 0) {
        let sel = 'tr.riga-articolo'
        for (const t of termini) sel += `:has-text("${t.replace(/"/g, '')}")`
        if (await pg.locator(sel).count() > 0) return pg.locator(sel).first()
      }
      o.log(`[CERCA] ${query} non trovato in rep.${reparto}, provo la ricerca dal modulo...`)
    }

    // Strategia B: ricerca dal modulo nel preventivo gia' aperto
    await pg.goto(`${BASE_URL}/esp/ordine.asp?tipo_ord_prev=3&nOrdine=${nOrdine}`)
    await pg.waitForTimeout(1000)
    if ((paginaDiLogin(pg.url()) || !pg.url().includes('/esp/ordine.asp')) && !riprovato) {
      o.log('[SESSION] Sessione scaduta, ri-login...')
      pronto = false
      return cercaRiga(await pagina(), query, reparto, true)
    }
    await pg.fill('#thSearchArticolo', query)
    await pg.press('#thSearchArticolo', 'Enter')
    await pg.waitForTimeout(3500)

    const perAttr2 = pg.locator(`tr.riga-articolo[data-codice="${safe}"]`)
    if (await perAttr2.count() > 0) return perAttr2.first()
    const termini2 = query.split(/\||\s+/).filter(t => t.trim().length > 0)
    const lunghi = termini2.filter(t => t.length > 2)
    let sel = 'tr.riga-articolo'
    for (const t of (lunghi.length ? lunghi : termini2)) sel += `:has-text("${t.replace(/"/g, '')}")`
    await pg.waitForTimeout(2000)
    return (await pg.locator(sel).count()) > 0 ? pg.locator(sel).first() : null
  }

  /** Legge un articolo: null = non trovato sul CRM. */
  async function leggi(codice: string, reparto: number | null): Promise<RisultatoEsp | null> {
    const pg = await pagina()
    const codiceCRM = codicePerCRM(codice)
    let riga = await cercaRiga(pg, codice, reparto)
    if (!riga && codiceCRM !== codice) {
      o.log(`[SCRAPE] ${codice} → riprovo con la base: ${codiceCRM}`)
      // dopo un ri-login la pagina vecchia e' chiusa: si usa quella nuova
      riga = await cercaRiga(page ?? pg, codiceCRM, reparto)
    }
    if (!riga) return null
    const r = riga
    // le chiamate dopo un ri-login usano la pagina nuova
    const p = page ?? pg

    let descrizione = await r.getAttribute('data-descrizione').catch(() => null)
    if (!descrizione) descrizione = await r.locator('td:nth-child(4)').innerText().catch(() => '')
    descrizione = descrizione?.trim() || ''

    const immagineRel = await r.getAttribute('data-immagine').catch(() => null)
    const immagine_url = immagineRel ? BASE_IMG + immagineRel.trim() : null
    const um = (await r.locator('td:nth-child(7)').innerText().catch(() => '')).trim()

    let disponibile_al = false, qty_al = 0
    try {
      qty_al = parseFloat(await r.locator('input[id^="dispArticoloquant"]:not([id*="CT"])').first().inputValue({ timeout: 1000 })) || 0
      disponibile_al = qty_al > 0
    } catch { /* campo assente */ }
    let disponibile_ct = false, qty_ct = 0
    try {
      qty_ct = parseFloat(await r.locator('input[id^="dispArticoloCTquant"]').first().inputValue({ timeout: 1000 })) || 0
      disponibile_ct = qty_ct > 0
    } catch { /* campo assente */ }
    if (!disponibile_al && !qty_al) {
      try { disponibile_al = (await r.locator('img[src*="semaforoV"]').count()) > 0 } catch { /* semaforo assente */ }
    }

    // Prezzo: quantita' 1 nella riga di ricerca → riga nel preventivo di prova → #totArtOrd{rowId}
    let prezzo: number | null = null
    let totale: number | null = null
    try {
      const qta = r.locator('input.qArticoloOrdine').first()
      await qta.click({ timeout: 2000 })
      await qta.fill('1')
      await p.waitForTimeout(200)
      await qta.press('Enter')
      await p.waitForTimeout(5000)
      const cerca = codiceCRM !== codice ? codiceCRM : codice
      const rowId = await p.evaluate((cod) => {
        const input = [...document.querySelectorAll<HTMLInputElement>('input[id^="codArtOrdine"]')].find(el => el.value === cod)
        const m = input?.id.match(/codArtOrdine(\d+)/)
        return m ? m[1] : null
      }, cerca)
      if (rowId) {
        totale = parseNumero(await p.locator(`#totArtOrd${rowId}`).innerText({ timeout: 3000 }).catch(() => null))
        prezzo = totale
        o.log(`[PRICE] ${codice} → totale ${totale} (riga ${rowId})`)
      } else {
        o.log(`[PRICE] ${codice} → riga del preventivo non trovata`)
      }
    } catch (e) {
      o.log(`[PRICE] Errore ${codice}: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
    }

    return { codice, descrizione, immagine_url, um, prezzo, totale, disponibile_al, disponibile_ct, qty_al, qty_ct }
  }

  return {
    leggi,
    chiudi,
    prepara: () => pagina().then(() => undefined),
    nOrdine: () => (nOrdine === '0' ? null : nOrdine),
    attivo: () => pronto,
    /** Momento dell'ultimo login non riuscito (null se l'ultimo e' riuscito o non e' mai stato tentato) */
    loginFallitoAt: () => loginFallitoAt,
  }
}
