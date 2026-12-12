import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'
import { normalizzaProgetto } from '@/lib/inox/normalizza'

describe('normalizzaProgetto (prima di salvare quello che manda il browser)', () => {
  it('un progetto buono resta uguale', () => {
    const p = E.migrate(E.defaultProject())
    expect(normalizzaProgetto(p)).toEqual(p)
  })
  it('toglie i tubi che non sono a catalogo (niente testo libero nei disegni)', () => {
    const p = E.migrate(E.defaultProject())
    const n = p.nodes.TA.items.length
    p.nodes.TA.items.push({ ...p.nodes.TA.items[0], id: 999, k: '<img src=x onerror=alert(1)>' })
    expect(normalizzaProgetto(p).nodes.TA.items).toHaveLength(n)
  })
  it('numeri non validi tornano numeri, finitura sconosciuta = satinato', () => {
    const p = E.migrate(E.defaultProject()) as unknown as { frame: Record<string, unknown>; nodes: { TA: { items: Record<string, unknown>[] } } }
    p.frame.L = '"><script>'
    p.nodes.TA.items[0].x = 'abc'
    p.nodes.TA.items[0].fin = '<b>'
    const q = normalizzaProgetto(p)
    expect(q.frame.L).toBe(E.defaultProject().frame.L)
    expect(q.nodes.TA.items[0].x).toBe(0)
    expect(q.nodes.TA.items[0].fin).toBe('sat')
  })
})
