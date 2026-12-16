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

describe('scadenzePerCategoria', () => {
  it('una riga per categoria nell’ordine Fornitori, Finanziamenti, Utenze, Tasse, Altro; totale in fondo', async () => {
    const { scadenzePerCategoria, NOMI_CATEGORIA } = await import('@/lib/riepilogo-scadenze')
    const c = (categoria: string, data_scadenza: string | null, importo: number, pagato = false) => ({ categoria, data_scadenza, importo, pagato, annullata: false })
    const t = scadenzePerCategoria([
      c('finanziamento', '2027-01-01', 1000),
      c('assegno', '2026-12-01', 200),
      c('assegno', null, 50),
      c('utenza', '2027-02-01', 30),
      c('tassa', '2026-01-01', 99, true),
      c('sconosciuta', null, 5),
    ], '2026-12-16')
    expect(t.righe.map(r => r.categoria)).toEqual(['assegno', 'finanziamento', 'utenza', 'tassa', 'altro'])
    expect(NOMI_CATEGORIA.assegno).toBe('Fornitori')
    const forn = t.righe[0]
    expect(forn.programmate).toEqual({ importo: 200, n: 1 })
    expect(forn.scadute).toEqual({ importo: 200, n: 1 })
    expect(forn.daProgrammare).toEqual({ importo: 50, n: 1 })
    expect(forn.totale).toBe(250)
    expect(t.righe[3].totale).toBe(0)
    expect(t.righe[4].daProgrammare).toEqual({ importo: 5, n: 1 }) // categoria ignota → Altro
    expect(t.totale.totale).toBe(1285)
    expect(t.totale.programmate.n).toBe(3)
  })
})
