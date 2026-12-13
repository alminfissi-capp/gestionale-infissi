// Regole pure del lettore prezzi ESP: usate da WinStudio (coda) e dal programma sui PC (lettore-esp/).
// Niente import: il lettore gira con Node che toglie i tipi al volo e copia questo file cosi' com'e'.
// Spec: docs/superpowers/specs/2026-12-13-lettore-esp-pc-design.md

/** Il JSON che il lettore scrive come risultato: lo stesso di /api/item del vecchio esp-backend. */
export interface RisultatoEsp {
  codice?: string
  descrizione?: string | null
  immagine_url?: string | null
  um?: string | null
  prezzo?: number | string | null
  totale?: number | string | null
  disponibile_al?: unknown
  disponibile_ct?: unknown
  qty_al?: number | string | null
  qty_ct?: number | string | null
}

export type EsitoEsp =
  | { esito: 'ok'; json: RisultatoEsp }
  | { esito: 'non_trovato' | 'errore' | 'spento' | 'scaduta' }

/** WinStudio considera spento un lettore senza segnale da piu' di 2 minuti. */
export const LETTORE_SPENTO_DOPO_MS = 2 * 60 * 1000
export const ATTESA_MAX_MS = 90_000

const SUFFISSI_FPPRO = ['_PVC', '_ALU']

/** Suffissi FP PRO non presenti sul CRM Edilsider (come scraper.js). */
export function codicePerCRM(codice: string): string {
  for (const s of SUFFISSI_FPPRO) if (codice.endsWith(s)) return codice.slice(0, -s.length)
  return codice
}

/** Numero letto dalla pagina Edilsider (come scraper.js): zero o illeggibile = null. */
export function parseNumero(testo: string | null | undefined): number | null {
  if (!testo) return null
  const n = parseFloat(testo.trim().replace(/[^\d,.]/g, '').replace(',', '.'))
  return isNaN(n) || n <= 0 ? null : n
}

function prezzoDa(v: unknown): number | null {
  if (v == null) return null
  const n = parseFloat(String(v).replace(/[€\s]/g, '').replace(',', '.'))
  return isNaN(n) ? null : n
}

/** Riga di catalogo_prezzi e campi di catalogo_articoli da un risultato ESP (prima duplicato in due punti). */
export function rigaPrezzoDaEsp(json: RisultatoEsp) {
  const campiArticolo: { descrizione?: string; immagine_url?: string; um?: string; prezzo_acquisto?: number } = {}
  if (json.descrizione) campiArticolo.descrizione = json.descrizione
  if (json.immagine_url) campiArticolo.immagine_url = json.immagine_url
  if (json.um) campiArticolo.um = json.um
  // totale = costo reale di 1 unita' di magazzino (barra intera, accessorio...); prezzo come ripiego
  const acquisto = prezzoDa(json.totale ?? json.prezzo)
  if (acquisto != null) campiArticolo.prezzo_acquisto = acquisto
  return {
    prezzo: prezzoDa(json.prezzo),
    disponibile_al: Boolean(json.disponibile_al),
    disponibile_ct: Boolean(json.disponibile_ct),
    qty_al: Number(json.qty_al ?? 0),
    qty_ct: Number(json.qty_ct ?? 0),
    campiArticolo,
  }
}

/** Almeno un lettore ha dato segnale negli ultimi 2 minuti. */
export function lettoreAcceso(segnali: (string | null)[], ora: number): boolean {
  return segnali.some(s => s != null && ora - Date.parse(s) <= LETTORE_SPENTO_DOPO_MS)
}

/** Rilegge la richiesta finche' il lettore la chiude, al massimo 90 s. */
export async function attendiEsito(
  leggi: () => Promise<{ stato: string; risultato: unknown; errore: string | null } | null>,
  attendi: (ms: number) => Promise<void>,
  adesso: () => number,
  maxMs = ATTESA_MAX_MS,
  passoMs = 1000,
): Promise<EsitoEsp> {
  const inizio = adesso()
  for (;;) {
    const r = await leggi()
    if (!r) return { esito: 'errore' }
    if (r.stato === 'completata') return { esito: 'ok', json: (r.risultato ?? {}) as RisultatoEsp }
    if (r.stato === 'non_trovato') return { esito: 'non_trovato' }
    if (r.stato === 'errore') return { esito: 'errore' }
    if (adesso() - inizio >= maxMs) return { esito: 'scaduta' }
    await attendi(passoMs)
  }
}

/** Stato di un PC per Impostazioni → Collegamenti: segnale = vivo, ok = in grado di entrare in Edilsider. */
export function statoLettore(segnale: string | null, ok: string | null, ora: number): { acceso: boolean; problema: boolean; testo: string } {
  if (!segnale) return { acceso: false, problema: false, testo: 'mai partito' }
  const ms = ora - Date.parse(segnale)
  if (ms <= LETTORE_SPENTO_DOPO_MS) {
    const sano = ok != null && ora - Date.parse(ok) <= LETTORE_SPENTO_DOPO_MS
    return sano ? { acceso: true, problema: false, testo: 'attivo' } : { acceso: true, problema: true, testo: 'acceso, ma non entra in Edilsider' }
  }
  const min = Math.floor(ms / 60_000)
  if (min < 60) return { acceso: false, problema: false, testo: `spento da ${min} min` }
  const ore = Math.floor(min / 60)
  if (ore < 48) return { acceso: false, problema: false, testo: `spento da ${ore} h` }
  return { acceso: false, problema: false, testo: `spento da ${Math.floor(ore / 24)} giorni` }
}

/**
 * Pagina di login di Edilsider: con password sbagliata o sessione scaduta il CRM porta a
 * /esp/default.asp?azione=showlogin, che contiene /esp/ (il vecchio scraper la scambiava per "dentro").
 */
export function paginaDiLogin(url: string): boolean {
  const u = new URL(url)
  return /azione=showlogin/i.test(u.search) || u.pathname === '/' || !u.pathname.startsWith('/esp/')
}
