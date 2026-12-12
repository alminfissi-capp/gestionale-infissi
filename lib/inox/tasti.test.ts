import { describe, expect, it } from 'vitest'
import { tastiAlDisegno } from '@/lib/inox/tasti'

describe('frecce e Canc al disegno della sezione', () => {
  it('no mentre si scrive o con un pulsante selezionato (es. dopo «Ruota»)', () => {
    for (const t of ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A']) expect(tastiAlDisegno(t)).toBe(false)
  })
  it('sì quando il fuoco non è su un comando', () => {
    expect(tastiAlDisegno('BODY')).toBe(true)
    expect(tastiAlDisegno('DIV')).toBe(true)
    expect(tastiAlDisegno(undefined)).toBe(true)
  })
})
