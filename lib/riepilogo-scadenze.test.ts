import { describe, expect, it } from 'vitest'
import { riepilogoScadenze } from '@/lib/riepilogo-scadenze'

const r = (data_scadenza: string | null, importo: number, pagato = false, annullata = false) => ({ data_scadenza, importo, pagato, annullata })

describe('riepilogoScadenze', () => {
  it('programmate da pagare, di cui scadute, da programmare e totale', () => {
    const t = riepilogoScadenze([
      r('2026-12-10', 100), // scaduta
      r('2026-12-16', 200), // oggi: non ancora scaduta
      r('2027-01-05', 300),
      r(null, 50),
      r(null, 25),
      r('2026-11-01', 999, true), // pagata: fuori
      r('2026-11-01', 777, false, true), // annullata: fuori
      r(null, 888, false, true), // annullata senza data: fuori
    ], '2026-12-16')
    expect(t.programmate).toEqual({ importo: 600, n: 3 })
    expect(t.scadute).toEqual({ importo: 100, n: 1 })
    expect(t.daProgrammare).toEqual({ importo: 75, n: 2 })
    expect(t.totale).toBe(675)
  })
  it('importi come stringhe (numeric di Postgres) e centesimi senza errori di somma', () => {
    const t = riepilogoScadenze([{ data_scadenza: '2027-01-01', importo: '0.1', pagato: false, annullata: false }, { data_scadenza: '2027-01-01', importo: '0.2', pagato: false, annullata: false }], '2026-12-16')
    expect(t.programmate.importo).toBe(0.3)
  })
  it('nessuna scadenza: tutto a zero', () => {
    expect(riepilogoScadenze([], '2026-12-16')).toEqual({ programmate: { importo: 0, n: 0 }, scadute: { importo: 0, n: 0 }, daProgrammare: { importo: 0, n: 0 }, totale: 0 })
  })
})
