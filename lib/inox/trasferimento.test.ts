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

describe('noteRigaInox', () => {
  it('posizione, vetri, tubolare e accessori usati', async () => {
    const { InoxEngine: E } = await import('@/lib/inox/motore')
    const { noteRigaInox } = await import('@/lib/inox/trasferimento')
    const p = E.defaultProject()
    p.acc[1].q = 0
    const n = noteRigaInox(p, 'Ingresso').split('\n')
    expect(n[0]).toBe('Posizione: Ingresso')
    expect(n).toContain('Vetro ante: 55.1')
    expect(n.some(r => r.startsWith('Vetro fissi'))).toBe(false) // nessun fisso nella porta 2 ante
    expect(n).toContain('Materiale: acciaio inox')
    expect(n).toContain('Finiture: satinato, grezzo')
    const acc = n.find(r => r.startsWith('Accessori: '))!
    expect(acc).toContain('Cerniera inox a 2 ali da 140 a sfilare (402I-140)')
    expect(acc).not.toContain('Catenaccio')
  })
  it('senza posizione e con fissi', async () => {
    const { InoxEngine: E } = await import('@/lib/inox/motore')
    const { noteRigaInox } = await import('@/lib/inox/trasferimento')
    const p = E.defaultProject(); E.applyPreset(p, 'fpf')
    const n = noteRigaInox(p, '  ').split('\n')
    expect(n[0]).toBe('Vetro ante: 55.1')
    expect(n).toContain('Vetro fissi: 55.1')
  })
})
