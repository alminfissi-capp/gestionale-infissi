import { describe, expect, it } from 'vitest'
import { passoDaParametro } from '@/lib/inox/passi'

describe('passi dell\'editor', () => {
  it('passi nuovi e link vecchi', () => {
    expect(passoDaParametro('disegno')).toBe('disegno')
    expect(passoDaParametro('forma')).toBe('disegno')
    expect(passoDaParametro('tubi')).toBe('progettazione')
    expect(passoDaParametro('vetri')).toBe('progettazione')
    expect(passoDaParametro('costi')).toBe('costi')
    expect(passoDaParametro(null)).toBe('disegno')
    expect(passoDaParametro('boh')).toBe('disegno')
  })
})
