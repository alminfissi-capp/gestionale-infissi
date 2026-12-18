import { describe, expect, it } from 'vitest'
import { leggiParametri, parametriUguali, zonaDelCertificato, zonaProposta } from './parametri'
import { motiviStampa, type EsitoVoceTrasmittanza } from './voce'

const ok = { ok: true } as EsitoVoceTrasmittanza

describe('motiviStampa', () => {
  it('senza zona: la chiede', () => expect(motiviStampa({}, [ok], true).join()).toContain('zona climatica'))
  it('stampa spenta: verifica contro FP PRO', () => expect(motiviStampa({ zona: 'E' }, [ok], false).join()).toContain('Verifica'))
  it('una voce bloccata: blocca la stampa', () =>
    expect(motiviStampa({ zona: 'E' }, [ok, { ok: false, motivi: ['x'] }], true).join()).toContain('bloccat'))
  it('nessuna voce: motivo', () => expect(motiviStampa({ zona: 'E' }, [], true).join()).toContain('Nessuna voce'))
  it('tutto a posto: nessun motivo', () => expect(motiviStampa({ zona: 'E' }, [ok], true)).toEqual([]))
})

describe('zonaProposta', () => {
  const comuni = [
    { comune: 'FORLI\'', zona: 'D' }, { comune: 'CESENA', zona: 'E' }, { comune: 'CASTRO', zona: 'C' }, { comune: 'CASTRO', zona: 'E' },
  ]
  it('senza maiuscole e accenti', () => expect(zonaProposta(comuni, 'Forlì')).toBe('D'))
  it('spazi in piu', () => expect(zonaProposta(comuni, '  cesena ')).toBe('E'))
  it('comune ambiguo con zone diverse: null', () => expect(zonaProposta(comuni, 'Castro')).toBeNull())
  it('non trovato o vuoto: null', () => {
    expect(zonaProposta(comuni, 'Atlantide')).toBeNull()
    expect(zonaProposta(comuni, null)).toBeNull()
  })
})

describe('leggiParametri', () => {
  it('tiene solo i campi validi', () => {
    expect(leggiParametri({ ug: 1.1, bassoEmissivo: true, canalinaCalda: 'no', zona: 'Z', comune: ' Cesena ' }))
      .toEqual({ ug: 1.1, bassoEmissivo: true, comune: 'Cesena' })
  })
  it('Ug zero o negativo: tolto', () => expect(leggiParametri({ ug: 0, zona: 'E' })).toEqual({ zona: 'E' }))
  it('null: vuoto', () => expect(leggiParametri(null)).toEqual({}))
})

describe('zonaDelCertificato', () => {
  it('zona scelta a mano', () => expect(zonaDelCertificato({ zona: 'D' }, 'E')).toBe('D'))
  it('comune salvato: la zona del comune', () => expect(zonaDelCertificato({ comune: 'Cesena' }, 'E')).toBe('E'))
  it('solo la citta della scheda cliente, mai confermata: nessuna zona', () => expect(zonaDelCertificato({}, 'E')).toBeNull())
})

describe('parametriUguali', () => {
  it('stessi valori: uguali', () => expect(parametriUguali({ ug: 1.1, bassoEmissivo: true }, { bassoEmissivo: true, ug: 1.1 })).toBe(true))
  it('false e assente sono uguali per le spunte', () => expect(parametriUguali({ ug: 1.1 }, { ug: 1.1, canalinaCalda: false })).toBe(true))
  it('zona cambiata: diversi', () => expect(parametriUguali({ zona: 'E' }, { zona: 'D' })).toBe(false))
})

describe('leggiParametri: Ug fuori dai valori possibili', () => {
  it('Ug 11 (virgola dimenticata): tolto', () => expect(leggiParametri({ ug: 11 })).toEqual({}))
})
