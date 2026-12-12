import { describe, expect, it } from 'vitest'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import { applicaListino, listinoIniziale, nuovaVetrina } from '@/lib/inox/listino'

describe('listino inox', () => {
  it('applicaListino cambia prezzi e vetri e lascia forma e sezioni', () => {
    const p = E.defaultProject()
    const l = listinoIniziale()
    l.prices.kg.sat = 9.9
    l.vetri['55.1'] = 70
    const q = applicaListino(p, l)
    expect(q.prices.kg.sat).toBe(9.9)
    expect(q.glass.A.p).toBe(70)
    expect(q.frame).toEqual(p.frame)
    expect(q.nodes).toEqual(p.nodes)
    expect(p.prices.kg.sat).toBe(5.8) // l'originale non cambia
  })

  it('una vetrina nuova dal listino iniziale costa come il progetto di esempio', () => {
    const v = nuovaVetrina(listinoIniziale(), 'Vetrina', 'Mario Rossi')
    expect(v.name).toBe('Vetrina')
    expect(v.cliente).toBe('Mario Rossi')
    expect(E.calc(v).mat).toBeCloseTo(1505.03, 2)
  })

  it('il listino iniziale ha un prezzo per ogni vetro del catalogo', () => {
    const l = listinoIniziale()
    for (const [nome] of E.GLASS) expect(l.vetri[nome]).toBe(48)
    expect(l.acc.length).toBeGreaterThan(0)
    expect(l.cut.bar).toBe(6000)
  })
})

describe('applicaListino: correzioni della revisione', () => {
  it('tiene i €/m forzati nella vetrina (offerte del fornitore)', () => {
    const l = listinoIniziale()
    const p = E.migrate(E.defaultProject())
    p.prices.over['40x40x2|sat'] = 9.8
    expect(applicaListino(p, l).prices.over['40x40x2|sat']).toBe(9.8)
  })
  it('un progetto vecchio o incompleto non fa errore', () => {
    const q = applicaListino({ frame: { L: 1000 } } as unknown as ProgettoInox, listinoIniziale())
    expect(q.frame.L).toBe(1000)
    expect(q.glass.A.p).toBe(48)
  })
})
