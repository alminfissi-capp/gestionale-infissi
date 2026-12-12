import { describe, expect, it } from 'vitest'
import { InoxEngine as E, type NodoId } from '@/lib/inox/motore'
import { applicaFinitura, finituraGenerale, tubiConFinitura } from '@/lib/inox/finitura'

describe('finitura generale', () => {
  it("progetto di esempio: dice quello che c'è nei nodi usati", () => {
    const p = E.migrate(E.defaultProject())
    applicaFinitura(p, 'sat')
    expect(finituraGenerale(p)).toBe('sat')
    applicaFinitura(p, 'grezzo')
    expect(finituraGenerale(p)).toBe('grezzo')
  })
  it('un tubo diverso in un nodo usato = miste, e si contano', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    p.nodes.TA.items[0].fin = 'grezzo'
    expect(finituraGenerale(p)).toBe('miste')
    expect(tubiConFinitura(p, 'grezzo')).toBe(1)
  })
  it('tubi grezzi in un nodo NON usato non contano', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    const nonUsato = (Object.keys(E.NODES) as NodoId[]).find(k => !E.usedNodes(p)[k])!
    p.nodes[nonUsato].items.push({ ...p.nodes.TA.items[0], id: 9999, fin: 'grezzo' })
    expect(finituraGenerale(p)).toBe('sat')
    expect(tubiConFinitura(p, 'grezzo')).toBe(0)
  })
  it('applicaFinitura tocca anche i nodi non usati', () => {
    const p = E.migrate(E.defaultProject())
    applicaFinitura(p, 'grezzo')
    for (const n of Object.values(p.nodes)) for (const i of n.items) expect(i.fin).toBe('grezzo')
  })
  it('il prezzo scende passando a grezzo', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    const sat = E.calc(p).mProf
    applicaFinitura(p, 'grezzo')
    expect(E.calc(p).mProf).toBeLessThan(sat)
  })
})
