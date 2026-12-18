import { describe, expect, it } from 'vitest'
import { areePerBordo, type BordoLati } from './pesi-uf'

const uf = (aree: number[], valori: number[]) => aree.reduce((t, a, i) => t + a * valori[i], 0) / aree.reduce((t, a) => t + a, 0)
const lati4 = (campo: number): BordoLati[] => (['sinistra', 'alto', 'destra', 'basso'] as const).map(lato => ({ lati: [{ campo, lato }], lunghezza: 1 }))

// Calcoli salvati in FP PRO (105-2024): Uf medio ricavato dal numeratore (6 decimali).
describe('areePerBordo: Af diviso come FP PRO', () => {
  it('voce 4 (fisso + anta, montante): 1,4593627', () => {
    // Luci dalle posizioni dei pezzi nel JOB: fisso a sinistra, anta a destra, montante 155 mm fra le luci.
    const luci = [{ x0: 72, y0: 72, x1: 1449, y1: 2828 }, { x0: 1604, y0: 135, x1: 2855, y1: 2765 }]
    const bordi: BordoLati[] = [
      { lati: [{ campo: 0, lato: 'sinistra' }], lunghezza: 1 }, { lati: [{ campo: 0, lato: 'alto' }], lunghezza: 1 },
      { lati: [{ campo: 0, lato: 'basso' }], lunghezza: 1 },
      { lati: [{ campo: 1, lato: 'destra' }], lunghezza: 1 }, { lati: [{ campo: 1, lato: 'alto' }], lunghezza: 1 },
      { lati: [{ campo: 1, lato: 'basso' }], lunghezza: 1 },
      { lati: [{ campo: 0, lato: 'destra' }, { campo: 1, lato: 'sinistra' }], lunghezza: 2630 },
    ]
    const r = areePerBordo(2990, 2900, luci, bordi)
    if (!Array.isArray(r)) throw new Error(r.bloccato)
    expect(r[6]).toBeCloseTo(155 * 2900, 6)
    expect(r.reduce((t, a) => t + a, 0)).toBeCloseTo(2990 * 2900 - 1377 * 2756 - 1251 * 2630, 6)
    expect(uf(r, [1.3, 1.3, 1.3, 1.4, 1.4, 1.4, 1.7])).toBeCloseTo(1.4593627, 6)
  })
  it('voce 7 (porta + sopraluce, traverso): 1,8965035; zoccolo a trapezio', () => {
    const luci = [{ x0: 113, y0: 99, x1: 857, y1: 2251 }, { x0: 50, y0: 2406, x1: 920, y1: 2910 }]
    const bordi: BordoLati[] = [
      { lati: [{ campo: 0, lato: 'sinistra' }], lunghezza: 1 }, { lati: [{ campo: 0, lato: 'destra' }], lunghezza: 1 },
      { lati: [{ campo: 0, lato: 'basso' }], lunghezza: 1 },
      { lati: [{ campo: 1, lato: 'sinistra' }], lunghezza: 1 }, { lati: [{ campo: 1, lato: 'destra' }], lunghezza: 1 },
      { lati: [{ campo: 1, lato: 'alto' }], lunghezza: 1 },
      { lati: [{ campo: 0, lato: 'alto' }, { campo: 1, lato: 'basso' }], lunghezza: 744 },
    ]
    const r = areePerBordo(970, 2960, luci, bordi)
    if (!Array.isArray(r)) throw new Error(r.bloccato)
    expect(r[2]).toBeCloseTo(99 * (970 + 744) / 2, 6)
    expect(uf(r, [2, 2, 2.1, 1.5, 1.5, 1.5, 1.7])).toBeCloseTo(1.8965035, 6)
  })
  it('un vetro solo: quattro trapezi che fanno tutto l Af', () => {
    const r = areePerBordo(1000, 2000, [{ x0: 100, y0: 100, x1: 900, y1: 1900 }], lati4(0))
    if (!Array.isArray(r)) throw new Error(r.bloccato)
    expect(r[0]).toBeCloseTo(100 * (2000 + 1800) / 2, 6)
    expect(r[1]).toBeCloseTo(100 * (1000 + 800) / 2, 6)
    expect(r.reduce((t, a) => t + a, 0)).toBeCloseTo(1000 * 2000 - 800 * 1800, 6)
  })
  it('lato con profili ma senza sezione: bloccato', () => {
    const r = areePerBordo(1000, 2000, [{ x0: 100, y0: 100, x1: 900, y1: 1900 }], lati4(0).slice(0, 3))
    expect('bloccato' in r).toBe(true)
  })
  it('due sezioni sullo stesso lato: area divisa per lunghezza', () => {
    const b = lati4(0)
    b.push({ lati: [{ campo: 0, lato: 'basso' }], lunghezza: 3 })
    const r = areePerBordo(1000, 2000, [{ x0: 100, y0: 100, x1: 900, y1: 1900 }], b)
    if (!Array.isArray(r)) throw new Error(r.bloccato)
    expect(r[4]).toBeCloseTo(3 * r[3], 6)
  })
  it('voce 13 (due ante + traverso + vasistas): riporto che finisce contro il traverso, non verificato: bloccato', () => {
    const luci = [{ x0: 91.3, y0: 91.3, x1: 1228.45, y1: 1713 }, { x0: 1371.55, y0: 91.3, x1: 2508.7, y1: 1713 }, { x0: 91.3, y0: 1887, x1: 2508.7, y1: 2208.7 }]
    const bordi: BordoLati[] = [
      ...lati4(0).filter(b => b.lati[0].lato !== 'destra' && b.lati[0].lato !== 'alto'),
      ...lati4(1).filter(b => b.lati[0].lato !== 'sinistra' && b.lati[0].lato !== 'alto'),
      ...lati4(2).filter(b => b.lati[0].lato !== 'basso'),
      { lati: [{ campo: 0, lato: 'destra' }, { campo: 1, lato: 'sinistra' }], lunghezza: 1621.7 },
      { lati: [{ campo: 0, lato: 'alto' }, { campo: 2, lato: 'basso' }], lunghezza: 1137.15 },
      { lati: [{ campo: 1, lato: 'alto' }, { campo: 2, lato: 'basso' }], lunghezza: 1137.15 },
    ]
    const r = areePerBordo(2600, 2300, luci, bordi)
    expect('bloccato' in r && r.bloccato).toContain('non ancora verificat')
  })
})
