import { describe, expect, it } from 'vitest'
import { arricchisciDaCatalogo, completaListino, rigaArticolo } from '@/lib/inox/archivio-db'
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

describe('arricchisciDaCatalogo', () => {
  const r = (o: Record<string, unknown>) => rigaArticolo({ id: 'x', tipo: 'accessorio', codice: null, codice_esp: null, fornitore_id: null, ...o })
  const fornitori = [{ id: 'f', nome: 'CAME' }]
  it('riga di altro fornitore: prezzo, unita, foto e nome dal Magazzino', () => {
    const [a] = arricchisciDaCatalogo([r({ fornitore_id: 'f', codice: 'C1' })],
      [{ codice: 'C1', prezzo_acquisto: '12.40', um: 'PZ', immagine_url: 'i', foto_url: 'org/f.jpg' }], fornitori, 'https://x.co')
    expect(a.prezzo_catalogo).toBe(12.4); expect(a.um_catalogo).toBe('PZ'); expect(a.immagine_url).toBe('https://x.co/storage/v1/object/public/magazzino/org/f.jpg')
    expect(a.fornitore_nome).toBe('CAME'); expect(a.fuori_catalogo).toBe(false)
  })
  it('codice sparito dal Magazzino: fuori catalogo, nessun prezzo', () => {
    const [a] = arricchisciDaCatalogo([r({ fornitore_id: 'f', codice: 'C9' })], [], fornitori)
    expect(a.fuori_catalogo).toBe(true); expect(a.prezzo_catalogo).toBeNull()
  })
  it('riga ESP invariata', () => {
    const [a] = arricchisciDaCatalogo([r({ codice_esp: 'E', immagine_url: 'esp.jpg' })], [{ codice: 'E', prezzo_acquisto: 1, um: 'BR', immagine_url: null, foto_url: null }], fornitori)
    expect(a.prezzo_catalogo).toBeNull(); expect(a.fornitore_nome).toBeNull(); expect(a.immagine_url).toBe('esp.jpg'); expect(a.fuori_catalogo).toBe(false)
  })
})

describe('completaListino con le 5 finiture', () => {
  it('un listino vecchio con solo sat/grezzo prende le altre a 0', () => {
    const l = completaListino({ prices: { kg: { sat: 6, grezzo: 5 }, gasket: 1, over: {} } } as never)
    expect(l.prices.kg).toEqual({ sat: 6, lucido: 0, grezzo: 5, nero: 0, zincato: 0 })
  })
})
