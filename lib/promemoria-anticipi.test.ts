import { describe, expect, it } from 'vitest'
import { componiMessaggio, estraiFattura, giorniTra, sogliaDovuta } from './promemoria-anticipi'

describe('estraiFattura', () => {
  it('legge numero, anno e data dalla descrizione della distinta', () => {
    expect(estraiFattura('DAVIDE PILLITTERI - Fatt. 110/2026 del 27/10/2026'))
      .toEqual({ numero: '110', anno: 2026, data: '2026-10-27' })
    expect(estraiFattura('106/2026 del 4/1/2026')).toEqual({ numero: '106', anno: 2026, data: '2026-01-04' })
    expect(estraiFattura('Fatt. 90/2026')).toEqual({ numero: '90', anno: 2026, data: null })
  })
  it('null senza numero/anno', () => {
    expect(estraiFattura('Anticipo vario')).toBeNull()
  })
})

describe('sogliaDovuta', () => {
  it('sceglie la finestra della soglia piu piccola non superata', () => {
    expect(sogliaDovuta(20, [])).toBeNull()
    expect(sogliaDovuta(15, [])).toBe('15')
    expect(sogliaDovuta(12, [])).toBe('15')
    expect(sogliaDovuta(10, ['15'])).toBe('10')
    expect(sogliaDovuta(8, [])).toBe('10')
    expect(sogliaDovuta(5, ['15', '10'])).toBe('5')
    expect(sogliaDovuta(0, ['15', '10'])).toBe('5')
  })
  it('mai due volte la stessa soglia, mai dopo la scadenza', () => {
    expect(sogliaDovuta(14, ['15'])).toBeNull()
    expect(sogliaDovuta(3, ['5'])).toBeNull()
    expect(sogliaDovuta(-1, [])).toBeNull()
  })
  it('il manuale non conta come soglia', () => {
    expect(sogliaDovuta(15, ['manuale'])).toBe('15')
  })
})

describe('componiMessaggio', () => {
  const base = {
    nomeCliente: 'Davide Pillitteri',
    descrizione: 'DAVIDE PILLITTERI - Fatt. 110/2026 del 27/10/2026',
    scadenza: '2027-01-27',
    oggi: '2027-01-12',
    importo: 6704.8,
    iban: 'it60 x054 2811 1010 0000 0123 456',
    azienda: 'A.L.M. Infissi',
    telefono: '3807815885',
    email: 'info@example.it',
  }
  it('promemoria con giorni, importo, IBAN e contatti', () => {
    const { oggetto, testo } = componiMessaggio(base)
    expect(oggetto).toBe('Promemoria scadenza fattura n. 110/2026 – A.L.M. Infissi')
    expect(testo).toContain('Gentile Davide Pillitteri,')
    expect(testo).toContain('tra 15 giorni, il 27/01/2027, scade il pagamento della fattura n. 110/2026 del 27/10/2026, per un importo di € 6.704,80.')
    expect(testo).toContain('IT60X0542811101000000123456')
    expect(testo).toContain('al numero 380 781 5885 o all\'indirizzo info@example.it')
  })
  it('senza IBAN e senza importo non scrive quelle parti', () => {
    const { testo } = componiMessaggio({ ...base, iban: null, importo: null })
    expect(testo).not.toContain('IBAN')
    expect(testo).not.toContain('importo')
  })
  it('scaduta: sollecito', () => {
    const { oggetto, testo } = componiMessaggio({ ...base, oggi: '2027-02-01' })
    expect(oggetto).toMatch(/^Sollecito/)
    expect(testo).toContain('il 27/01/2027 è scaduto il pagamento')
  })
  it('giorniTra', () => {
    expect(giorniTra('2027-01-12', '2027-01-27')).toBe(15)
    expect(giorniTra('2026-03-28', '2026-03-30')).toBe(2)
  })
})
