import { describe, expect, it } from 'vitest'
import { completaListino, rigaArticolo } from '@/lib/inox/archivio-db'
import { listinoIniziale } from '@/lib/inox/listino'

describe('completaListino', () => {
  it('listino di prima: vetri iniziali aggiunti, niente spessori', () => {
    const l = completaListino({ vetri: { Mio: 10 } })
    expect(Object.keys(l.vetri)).toEqual(expect.arrayContaining(['Mio', ...Object.keys(listinoIniziale().vetri)]))
    expect(l.spessori).toBeUndefined()
  })
  it("listino dall'archivio: solo i suoi vetri, spessori tenuti", () => {
    const l = completaListino({ vetri: { Mio: 10 }, spessori: { Mio: 8 } })
    expect(l.vetri).toEqual({ Mio: 10 })
    expect(l.spessori).toEqual({ Mio: 8 })
  })
})

describe('rigaArticolo', () => {
  it('numeric in stringa diventano numeri, vuoti null', () => {
    const a = rigaArticolo({ id: 'x', prezzo_esp: '48.50', costo_manuale: null, ordine: '3', q: '2' })
    expect(a.prezzo_esp).toBe(48.5); expect(a.costo_manuale).toBeNull(); expect(a.ordine).toBe(3); expect(a.q).toBe(2)
  })
})
