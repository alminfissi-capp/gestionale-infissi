import { describe, expect, it } from 'vitest'
import { LIMITI_UW, esitoLimite } from './limiti'

describe('limiti ENEA (DM 6/8/2020 all. E, riga iv)', () => {
  it('valori per zona', () => expect(LIMITI_UW).toEqual({ A: 2.6, B: 2.6, C: 1.75, D: 1.67, E: 1.3, F: 1 }))
  it('uguale al limite: rispettato', () => expect(esitoLimite(1.3, 'E')).toEqual({ limite: 1.3, rispettato: true }))
  it('sopra il limite: non rispettato', () => expect(esitoLimite(1.31, 'E').rispettato).toBe(false))
})
