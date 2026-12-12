import { describe, expect, it } from 'vitest'
import { righeDaSostituire } from '@/lib/inox/trasferimento'

const righe = [
  { id: 'fp1', config_fppro: { rilievoId: 'R1' }, config_inox: null },
  { id: 'fp2', config_fppro: { rilievoId: 'R2' }, config_inox: null },
  { id: 'in1', config_fppro: null, config_inox: { progettoId: 'P1' } },
  { id: 'in2', config_fppro: null, config_inox: { progettoId: 'P2' } },
  { id: 'lib', config_fppro: null, config_inox: null },
]

describe('righeDaSostituire', () => {
  it('progetto inox: solo le sue righe, mai quelle FP', () => {
    expect(righeDaSostituire(righe, { progettoInoxId: 'P1' })).toEqual(['in1'])
  })
  it('rilievo FP: come prima', () => {
    expect(righeDaSostituire(righe, { rilievoId: 'R1' })).toEqual(['fp1'])
  })
  it('aggiungi in fondo: niente da togliere', () => {
    expect(righeDaSostituire(righe, null)).toEqual([])
  })
})
