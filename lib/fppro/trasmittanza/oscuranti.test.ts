import { describe, expect, it } from 'vitest'
import type { NodoStruttura, PezzoStruttura } from '../strutture-xml'
import { eOscurante } from './oscuranti'

const nodo = (tipo: number, figli: NodoStruttura[] = [], pezzi: number[] = []): NodoStruttura => ({
  tipo, codice: 0, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], figli,
  pezzi: pezzi.map(t => ({ tipo: t, dxf: '', serie: '', indice: 0 }) as unknown as PezzoStruttura),
} as unknown as NodoStruttura)

describe('oscuranti fuori dalla trasmittanza', () => {
  it('persiana: telaio, anta e lamelle 8641, nessun vetro', () =>
    expect(eOscurante([nodo(8600, [nodo(8610, [nodo(8641)])])])).toBe(true))
  it('scuro: anta con pannello, nessun telaio', () =>
    expect(eOscurante([nodo(-1, [nodo(8610, [nodo(8500)], [8090, 8500])])])).toBe(true))
  it('finestra: telaio, anta e vetro', () =>
    expect(eOscurante([nodo(8600, [nodo(8610, [nodo(8510)], [8510])])])).toBe(false))
  it('banconata vetrata con nodo 8641: resta serramento', () =>
    expect(eOscurante([nodo(8600, [nodo(8641), nodo(8510)])])).toBe(false))
  it('porta cieca con telaio e pannello: non e\' un oscurante (resta bloccata, non esclusa)', () =>
    expect(eOscurante([nodo(8600, [nodo(8610, [nodo(8500)], [8500])])])).toBe(false))
})
