import { describe, it, expect } from 'vitest'
import { tipoArrivoPerFornitore } from './produzione-calendario'

const tipi = [
  { chiave: 'ricez_alluminio' },
  { chiave: 'lavorazione' },
  { chiave: 'ricez_vetri' },
  { chiave: 'ricez_accessori' },
]

describe('tipoArrivoPerFornitore', () => {
  it('propone la ricezione della categoria del fornitore', () => {
    expect(tipoArrivoPerFornitore(tipi, 'vetri')).toBe('ricez_vetri')
    expect(tipoArrivoPerFornitore(tipi, 'accessori')).toBe('ricez_accessori')
    expect(tipoArrivoPerFornitore(tipi, 'alluminio')).toBe('ricez_alluminio')
  })

  it('senza categoria propone la prima ricezione, come prima', () => {
    expect(tipoArrivoPerFornitore(tipi, null)).toBe('ricez_alluminio')
  })

  it('se il tipo della categoria e\' stato eliminato ripiega sulla prima ricezione', () => {
    expect(tipoArrivoPerFornitore([{ chiave: 'lavorazione' }, { chiave: 'ricez_vetri' }], 'accessori')).toBe('ricez_vetri')
  })

  it('senza nessuna ricezione propone il primo tipo, e niente se non ce ne sono', () => {
    expect(tipoArrivoPerFornitore([{ chiave: 'lavorazione' }], 'vetri')).toBe('lavorazione')
    expect(tipoArrivoPerFornitore([], 'vetri')).toBe('')
  })
})
