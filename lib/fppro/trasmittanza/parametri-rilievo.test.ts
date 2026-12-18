import { describe, expect, it } from 'vitest'
import { leggiParametri, zonaProposta } from './parametri'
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
