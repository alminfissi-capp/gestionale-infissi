import { describe, expect, it } from 'vitest'
import { InoxEngine as E, type NodoId } from '@/lib/inox/motore'
import { applicaFinitura, cambiaMateriale, finituraGenerale, nodiDaMostrare, tubiConFinitura, tuttiCon } from '@/lib/inox/finitura'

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

describe('montanti tagliati anche senza ante accanto (revisione)', () => {
  const dueFissi = () => {
    const p = E.migrate(E.defaultProject())
    p.frame.cols[0].rows[0].type = 'F'
    E.ops.splitV(p, p.frame.cols[0].rows[0].id)
    applicaFinitura(p, 'sat')
    return p
  }
  it('il montante grezzo del nodo MA conta: finiture miste', () => {
    const p = dueFissi()
    expect(E.usedNodes(p).MA).toBe(false) // il motore non lo segna, ma lo taglia
    expect(p.nodes.MA.items.some(i => i.role === 'montante')).toBe(true)
    for (const i of p.nodes.MA.items) i.fin = 'grezzo'
    expect(finituraGenerale(p)).toBe('miste')
    expect(tubiConFinitura(p, 'grezzo')).toBeGreaterThan(0)
  })
  it('il nodo MA si mostra in Progettazione quando ci sono montanti o traversi', () => {
    const p = dueFissi()
    expect(nodiDaMostrare(p)).toContain('MA')
    expect(nodiDaMostrare(E.migrate(E.defaultProject()))).not.toContain('MA')
  })
})

describe('tuttiCon', () => {
  it('basta un tubo diverso in qualsiasi nodo per dire di no', () => {
    const p = E.migrate(E.defaultProject()); applicaFinitura(p, 'sat')
    expect(tuttiCon(p, 'sat')).toBe(true)
    p.nodes.MA.items[0].fin = 'grezzo'
    expect(tuttiCon(p, 'sat')).toBe(false)
  })
})

describe('materiale e finiture nuove', () => {
  it('cambiaMateriale porta ogni tubo alla finitura di arrivo; la generale la riconosce', () => {
    const p = E.migrate(E.defaultProject())
    cambiaMateriale(p, 'zincato')
    expect(Object.values(p.nodes).every(n => n.items.every(i => i.fin === 'zincato'))).toBe(true)
    expect(finituraGenerale(p)).toBe('zincato')
  })
})

describe('finituraGenerale col materiale', () => {
  it('vetrina senza tubi: la prima finitura del materiale', () => {
    const p = E.migrate(E.defaultProject())
    for (const n of Object.values(p.nodes)) n.items = []
    expect(finituraGenerale(p)).toBe('sat')
    expect(finituraGenerale(p, 'ferro')).toBe('nero')
  })
  it('con tubi il materiale non conta', () => {
    const p = E.migrate(E.defaultProject())
    applicaFinitura(p, 'zincato')
    expect(finituraGenerale(p, 'ferro')).toBe('zincato')
  })
})
