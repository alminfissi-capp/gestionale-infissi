import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'
import { tubiDaSistemare } from '@/lib/inox/disponibili'

const tuttiDisponibili = (p: ReturnType<typeof E.defaultProject>) =>
  new Set(Object.values(p.nodes).flatMap(n => n.items.map(i => `${i.k}|${i.fin}`)))

describe('tubiDaSistemare', () => {
  it('vetrina d’esempio con tutto in archivio e prezzi: niente da sistemare', () => {
    const p = E.migrate(E.defaultProject())
    expect(tubiDaSistemare(p, tuttiDisponibili(p))).toEqual([])
  })
  it('tubo non in archivio', () => {
    const p = E.migrate(E.defaultProject())
    const d = tuttiDisponibili(p); d.delete('40x40x2|sat')
    expect(tubiDaSistemare(p, d)).toEqual([{ etichetta: '40x40x2.S', motivo: 'non in archivio' }])
  })
  it('lucido senza €/m e con €/kg a 0: senza prezzo; con €/m scritto va bene', () => {
    const p = E.migrate(E.defaultProject())
    p.nodes.TA.items.find(i => i.k === '40x40x2')!.fin = 'lucido'
    const d = tuttiDisponibili(p)
    expect(tubiDaSistemare(p, d)).toEqual([{ etichetta: '40x40x2.L', motivo: 'senza prezzo' }])
    p.prices.over['40x40x2|lucido'] = 14
    expect(tubiDaSistemare(p, d)).toEqual([])
  })
  it('progetto vecchio con kg solo sat/grezzo: il lucido e’ senza prezzo, non NaN', () => {
    const p = E.migrate(E.defaultProject())
    p.prices.kg = { sat: 5.8, grezzo: 5.4 }
    p.nodes.TA.items.find(i => i.k === '40x40x2')!.fin = 'lucido'
    expect(tubiDaSistemare(p, tuttiDisponibili(p))).toEqual([{ etichetta: '40x40x2.L', motivo: 'senza prezzo' }])
  })
})

describe('vetrineBloccate', () => {
  it('per ogni vetrina con tubi da sistemare: id e testo', async () => {
    const { vetrineBloccate } = await import('@/lib/inox/disponibili')
    const p = E.migrate(E.defaultProject())
    const d = tuttiDisponibili(p); d.delete('40x40x2|sat')
    const m = vetrineBloccate([{ id: 'a', progetto: p }, { id: 'b', progetto: E.defaultProject() }], d)
    expect(m.get('a')).toBe('40x40x2.S (non in archivio)')
    expect(m.has('b')).toBe(true) // il progetto d'esempio ha lo stesso tubo
    expect(vetrineBloccate([{ id: 'c', progetto: p }], tuttiDisponibili(p)).size).toBe(0)
  })
})
