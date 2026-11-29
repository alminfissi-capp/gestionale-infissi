import { describe, expect, it } from 'vitest'
import { isPaginaEsterna } from './pagine-esterne'

describe('isPaginaEsterna', () => {
  it('le pagine di fornitori e clienti sono esterne', () => {
    expect(isPaginaEsterna('/o/abc')).toBe(true)
    expect(isPaginaEsterna('/o/abc/conferma')).toBe(true)
    expect(isPaginaEsterna('/p/xyz')).toBe(true)
    expect(isPaginaEsterna('/conferma/tok/grazie')).toBe(true)
  })

  it('il gestionale no', () => {
    expect(isPaginaEsterna('/')).toBe(false)
    expect(isPaginaEsterna('/produzione/123')).toBe(false)
    expect(isPaginaEsterna('/offline')).toBe(false)
    expect(isPaginaEsterna('/ordini')).toBe(false)
  })
})
