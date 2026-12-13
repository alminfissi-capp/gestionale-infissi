import { describe, expect, it } from 'vitest'
import { attendiEsito, codicePerCRM, lettoreAcceso, parseNumero, rigaPrezzoDaEsp, statoLettore, paginaDiLogin } from '@/lib/esp/lettore-regole'

describe('codicePerCRM', () => {
  it('toglie i suffissi FP PRO', () => {
    expect(codicePerCRM('AB123_PVC')).toBe('AB123')
    expect(codicePerCRM('AB123_ALU')).toBe('AB123')
    expect(codicePerCRM('AI4TQS201,5')).toBe('AI4TQS201,5')
  })
})

describe('parseNumero (come lo scraper)', () => {
  it('toglie i simboli e usa la virgola come decimale', () => {
    expect(parseNumero('12,50 €')).toBe(12.5)
    expect(parseNumero(' 48 ')).toBe(48)
  })
  it('zero, vuoto o testo = null', () => {
    expect(parseNumero('0')).toBeNull()
    expect(parseNumero('')).toBeNull()
    expect(parseNumero(null)).toBeNull()
    expect(parseNumero('n.d.')).toBeNull()
  })
})

describe('rigaPrezzoDaEsp', () => {
  it('prezzo stringa italiana e disponibilita', () => {
    const r = rigaPrezzoDaEsp({ prezzo: '12,50', totale: 25, disponibile_al: 1, qty_al: '3', descrizione: 'Tubo', um: 'BR' })
    expect(r).toMatchObject({ prezzo: 12.5, disponibile_al: true, disponibile_ct: false, qty_al: 3, qty_ct: 0 })
    expect(r.campiArticolo).toEqual({ descrizione: 'Tubo', um: 'BR', prezzo_acquisto: 25 })
  })
  it('senza totale il prezzo di acquisto e il prezzo', () => {
    expect(rigaPrezzoDaEsp({ prezzo: 7 }).campiArticolo).toEqual({ prezzo_acquisto: 7 })
  })
  it('senza prezzo: null e nessun prezzo di acquisto', () => {
    const r = rigaPrezzoDaEsp({ immagine_url: 'x.jpg' })
    expect(r.prezzo).toBeNull()
    expect(r.campiArticolo).toEqual({ immagine_url: 'x.jpg' })
  })
})

describe('lettoreAcceso', () => {
  const ora = Date.parse('2026-12-13T12:00:00Z')
  it('segnale entro 2 minuti', () => {
    expect(lettoreAcceso(['2026-12-13T11:58:01Z'], ora)).toBe(true)
    expect(lettoreAcceso(['2026-12-13T11:57:59Z', null], ora)).toBe(false)
    expect(lettoreAcceso([null, '2026-12-13T11:59:30Z'], ora)).toBe(true)
    expect(lettoreAcceso([], ora)).toBe(false)
  })
})

describe('attendiEsito', () => {
  const orologio = () => {
    let t = 0
    return { adesso: () => t, attendi: async (ms: number) => { t += ms } }
  }
  it('completata al terzo giro', async () => {
    const o = orologio()
    let giri = 0
    const leggi = async () => (++giri < 3 ? { stato: 'in_corso', risultato: null, errore: null } : { stato: 'completata', risultato: { prezzo: 5 }, errore: null })
    expect(await attendiEsito(leggi, o.attendi, o.adesso)).toEqual({ esito: 'ok', json: { prezzo: 5 } })
  })
  it('non trovato ed errore', async () => {
    const o = orologio()
    expect(await attendiEsito(async () => ({ stato: 'non_trovato', risultato: null, errore: null }), o.attendi, o.adesso)).toEqual({ esito: 'non_trovato' })
    expect(await attendiEsito(async () => ({ stato: 'errore', risultato: null, errore: 'x' }), o.attendi, o.adesso)).toEqual({ esito: 'errore' })
  })
  it('mai chiusa: scaduta dopo 90 s', async () => {
    const o = orologio()
    expect(await attendiEsito(async () => ({ stato: 'in_attesa', risultato: null, errore: null }), o.attendi, o.adesso)).toEqual({ esito: 'scaduta' })
    expect(o.adesso()).toBeGreaterThanOrEqual(90000)
    expect(o.adesso()).toBeLessThan(92000)
  })
  it('riga sparita = errore', async () => {
    const o = orologio()
    expect(await attendiEsito(async () => null, o.attendi, o.adesso)).toEqual({ esito: 'errore' })
  })
})

describe('statoLettore', () => {
  const ora = Date.parse('2026-12-13T12:00:00Z')
  it('attivo, spento da minuti/ore/giorni, mai partito', () => {
    expect(statoLettore('2026-12-13T11:59:30Z', '2026-12-13T11:59:30Z', ora)).toEqual({ acceso: true, problema: false, testo: 'attivo' })
    expect(statoLettore('2026-12-13T11:50:00Z', '2026-12-13T11:50:00Z', ora)).toEqual({ acceso: false, problema: false, testo: 'spento da 10 min' })
    expect(statoLettore('2026-12-13T09:00:00Z', null, ora)).toEqual({ acceso: false, problema: false, testo: 'spento da 3 h' })
    expect(statoLettore('2026-12-10T12:00:00Z', null, ora)).toEqual({ acceso: false, problema: false, testo: 'spento da 3 giorni' })
    expect(statoLettore(null, null, ora)).toEqual({ acceso: false, problema: false, testo: 'mai partito' })
  })
  it('acceso ma non entra in Edilsider', () => {
    expect(statoLettore('2026-12-13T11:59:30Z', '2026-12-13T11:40:00Z', ora)).toEqual({ acceso: true, problema: true, testo: 'acceso, ma non entra in Edilsider' })
    expect(statoLettore('2026-12-13T11:59:30Z', null, ora)).toEqual({ acceso: true, problema: true, testo: 'acceso, ma non entra in Edilsider' })
  })
})

describe('paginaDiLogin', () => {
  it('login sbagliato o sessione scaduta: pagina di login anche sotto /esp/', () => {
    expect(paginaDiLogin('https://crm.edilsiderspa.it/esp/default.asp?azione=showlogin')).toBe(true)
    expect(paginaDiLogin('https://crm.edilsiderspa.it/')).toBe(true)
    expect(paginaDiLogin('https://crm.edilsiderspa.it/esp/ordine.asp?tipo_ord_prev=3&nOrdine=1030666')).toBe(false)
  })
})
