// Test del motore inox: portati da tests/engine.test.js del pacchetto originale, stessi valori
// (controllati a mano dall'utente sul progetto di esempio, porta 2 ante 1880x2550).
import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'

type Pezzo = { el: string; part: string; k: string; len: number; q: number }
const byPart = (P: Pezzo[], el: string, part: string, k?: string) =>
  P.find(x => x.el === el && x.part.startsWith(part) && (!k || x.k === k))!

describe('motore inox', () => {
  it('porta 2 ante: misure ante e vetri', () => {
    const p = E.defaultProject(), L = E.layout(p)
    expect(L.cells.length).toBe(1)
    const [a, b] = L.cells[0].leaves
    expect(a.w).toBe(883); expect(b.w).toBe(883); expect(a.h).toBe(2487)
    expect(Math.round(a.glass.x1 - a.glass.x0)).toBe(797)
    expect(Math.round(a.glass.y1 - a.glass.y0)).toBe(2401)
  })

  it('porta 2 ante: distinta e barre', () => {
    const p = E.defaultProject(), C = E.calc(p)
    expect(byPart(C.P, 'Telaio', 'montante', '50x10x1.5').len).toBe(2550)
    expect(byPart(C.P, 'Telaio', 'montante', '50x20x2').len).toBe(2520)
    expect(byPart(C.P, 'Anta', 'montante', '40x40x2').q).toBe(4)
    expect(byPart(C.P, 'Fermavetro anta', 'traverso').len).toBe(763)
    expect(byPart(C.P, 'Riporto centrale', 'su anta').len).toBe(2487)
    expect(C.bars).toBe(15)
    expect(C.warn).toEqual([])
  })

  it('fisso + porta + fisso: montanti, traversi inferiori, fermavetri', () => {
    const p = E.defaultProject(); E.applyPreset(p, 'fpf'); p.frame.cols[1].w = null
    const C = E.calc(p)
    expect(C.layout.mullions.length).toBe(2)
    expect(byPart(C.P, 'Telaio', 'traverso inferiore col. 1', '50x10x1.5').len).toBe(566.7)
    expect(byPart(C.P, 'Telaio', 'traverso inferiore col. 1', '40x10x1.5').len).toBe(531.7)
    expect(byPart(C.P, 'Montante intermedio', 'verticale', '60x20x1.5').len).toBe(2500)
    expect(byPart(C.P, 'Montante intermedio', 'verticale', '50x10x1.5').len).toBe(2480)
    expect(byPart(C.P, 'Fermavetro fisso', 'verticale').len).toBe(2450)
    expect(byPart(C.P, 'Fermavetro fisso', 'orizzontale').len).toBe(526.7)
    const gF = C.glass.list.find(g => g.kind === 'F')!
    expect(Math.round(gF.w * 10) / 10).toBe(560.7); expect(gF.h).toBe(2444); expect(gF.q).toBe(2)
  })

  it('ottimizzazione: nessuna barra supera la lunghezza utile', () => {
    const p = E.defaultProject(); E.applyPreset(p, 'fpf')
    const O = E.optimize(p, E.pieces(p))
    for (const o of O) for (const b of o.bars) {
      const used = b.cuts.reduce((a, x) => a + x.len, 0) + (b.cuts.length - 1) * p.cut.kerf
      expect(used).toBeLessThanOrEqual(p.cut.bar - p.cut.trim + 1e-6)
      expect(b.free).toBeGreaterThanOrEqual(-1e-6)
    }
  })

  it('migrazione dal formato v1', () => {
    const v1 = { lat: { items: E.defaultProject().nodes.TA.items, glass: { x: 98, y: 24.62 } }, cen: { items: [] }, L: 1000, H: 2200, n: 1, lati: 3, gPav: 8, gCen: 4 }
    const p = E.migrate(v1)
    expect(p.schema).toBe(E.SCHEMA); expect(p.frame.L).toBe(1000); expect(p.frame.cols[0].rows[0].type).toBe('A')
    expect(E.calc(p).cnt.a).toBe(1)
  })

  it('operazioni griglia: dividi e sposta montante', () => {
    const p = E.defaultProject(); const id = p.frame.cols[0].rows[0].id
    E.ops.splitV(p, id); expect(p.frame.cols.length).toBe(2)
    E.ops.moveMullion(p, 1, 1200); expect(p.frame.cols[0].w).toBe(1200); expect(p.frame.cols[1].w).toBe(680)
    E.ops.splitH(p, p.frame.cols[1].rows[0].id); expect(p.frame.cols[1].rows.length).toBe(2)
  })

  it('stima della manodopera sulla porta 2 ante', () => {
    const C = E.calc(E.defaultProject())
    expect(C.stima.pezzi).toBe(34)
    expect(C.stima.giunti).toBe(22)
    expect(C.stima.cordoneM).toBeCloseTo(27.4, 1)
    expect(C.mat).toBeCloseTo(1505.03, 2)
  })
})
