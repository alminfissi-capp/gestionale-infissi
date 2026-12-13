import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'
import { etichettaTubo, FINITURE, finitureDi, materialeDi, misureDi, nomeFinitura, sigla } from '@/lib/inox/finiture'

describe('finiture', () => {
  it('sigle, nomi e materiale', () => {
    expect(FINITURE).toEqual(['sat', 'lucido', 'grezzo', 'nero', 'zincato'])
    expect(FINITURE.map(sigla)).toEqual(['S', 'L', 'G', 'N', 'Z'])
    expect(nomeFinitura('lucido')).toBe('lucido'); expect(nomeFinitura('sat')).toBe('satinato')
    expect(materialeDi('zincato')).toBe('ferro'); expect(materialeDi('grezzo')).toBe('inox')
    expect(finitureDi('inox')).toEqual(['sat', 'lucido', 'grezzo']); expect(finitureDi('ferro')).toEqual(['nero', 'zincato'])
  })
  it('etichetta 40x20x2.S e spessore con virgola', () => {
    expect(etichettaTubo('40x20x2', 'sat')).toBe('40x20x2.S')
    expect(etichettaTubo('50x10x1.5', 'grezzo')).toBe('50x10x1,5.G')
  })
  it('misure: ferro solo spessori 1,5 2 3', () => {
    const ferro = misureDi('ferro')
    expect(ferro).toContain('40x20x2')
    expect(ferro.every(k => [1.5, 2, 3].includes(E.CAT[k].s))).toBe(true)
    expect(misureDi('inox').length).toBe(Object.keys(E.CAT).length)
  })
})

describe('motore: nomi ed etichette delle finiture', () => {
  it('finName conosce le 5 finiture; ktag = etichetta', () => {
    expect(E.util.finName('lucido')).toBe('lucido')
    expect(E.util.finName('zincato')).toBe('zincato')
    expect(E.util.finName('sat')).toBe('satinato')
    expect(E.util.ktag('40x40x2', 'nero')).toBe('40x40x2.N')
  })
  it('scritte dei tubi sul disegno e distinta con la sigla', () => {
    const p = E.defaultProject()
    expect(E.svg.node(p, 'TA', {})).toContain('40x40x2.S')
    expect(E.csv.cutList(p)).toContain('50x10x1,5.G')
    expect(p.prices.kg).toEqual({ sat: 5.8, lucido: 0, grezzo: 5.4, nero: 0, zincato: 0 })
  })
})
