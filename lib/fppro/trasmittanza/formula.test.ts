import { describe, expect, it } from 'vitest'
import { calcolaUw, leggiUg, parametriVoce, psiVetro, type Grandezze, type RigaPsi } from './formula'

const zero: Grandezze = { ag: 0, ap: 0, af: 0, lg: 0, lp: 0, ug: 0, up: 0, uf: 0, psiG: 0, psiP: 0 }

describe('calcolaUw (UNI EN ISO 10077-1, calcoli salvati in FP PRO)', () => {
  it('edilsider etichetta 12: 1,25', () => {
    const r = calcolaUw({ ...zero, ag: 2.649778, ug: 1.1, af: 1.120222, uf: 1.6 })
    expect(r.numeratore).toBeCloseTo(4.707111, 6)
    expect(r.denominatore).toBeCloseTo(3.77, 6)
    expect(r.uw).toBe(1.25)
  })
  it('varie etichetta 21: 1,68 con il bordo vetro', () => {
    const r = calcolaUw({ ...zero, ag: 1.14207, ug: 0.7, af: 0.67793, uf: 2.99, lg: 6.6276, psiG: 0.035 })
    expect(r.denominatore).toBeCloseTo(1.82, 6)
    expect(r.uw).toBe(1.68)
  })
})

describe('psiVetro', () => {
  const righe: RigaPsi[] = [
    { materiale: 2, basso_emissivo: false, canalina_calda: false, psi: 0.08 },
    { materiale: 2, basso_emissivo: true, canalina_calda: false, psi: 0.11 },
    { materiale: 2, basso_emissivo: false, canalina_calda: true, psi: 0.06 },
    { materiale: 2, basso_emissivo: true, canalina_calda: true, psi: 0.08 },
  ]
  it('alluminio TT basso emissivo: 0,11', () => expect(psiVetro(righe, 2, true, false)).toBe(0.11))
  it('alluminio TT canalina calda: 0,06', () => expect(psiVetro(righe, 2, false, true)).toBe(0.06))
  it('materiale senza riga: null (blocca)', () => expect(psiVetro(righe, 0, false, false)).toBeNull())
})

describe('leggiUg', () => {
  it('accetta la virgola', () => expect(leggiUg('1,1')).toBe(1.1))
  it('fuori dai valori possibili (0,3-6): 11 al posto di 1,1 non vale', () => {
    expect(leggiUg('11')).toBeNull()
    expect(leggiUg('0,2')).toBeNull()
    expect(leggiUg('0,5')).toBe(0.5)
    expect(leggiUg('5,8')).toBe(5.8)
  })
  it('vuoto, zero, negativo e testo non valgono', () => {
    for (const t of ['', '  ', '0', '-1', 'abc']) expect(leggiUg(t)).toBeNull()
  })
})

describe('parametriVoce', () => {
  it('vince la voce campo per campo', () => {
    expect(parametriVoce({ ug: 1.1, bassoEmissivo: true, canalinaCalda: false }, { ug: 0.7 }))
      .toEqual({ ug: 0.7, bassoEmissivo: true, canalinaCalda: false })
  })
  it('niente parametri: null', () => expect(parametriVoce(null, null)).toBeNull())
  it('senza Ug: null', () => expect(parametriVoce({ bassoEmissivo: true }, null)).toBeNull())
})
