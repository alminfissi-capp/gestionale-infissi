import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'
import { barreVetrina, calcolaVetrina, prezzoUnitarioRiga, descrizioneSchema, profiloConPercentuali, tipologiaRiga } from '@/lib/inox/costi'
import type { ProfiloCalcolo } from '@/lib/fppro/calcolo/tipi'

const profilo: ProfiloCalcolo = {
  spese_generali: 0.1, utile: 0.2, provvigione: 0,
  costo_taglio: 30, costo_lavorazione: 30, costo_montaggio: 30, costo_assemblaggio: 30, costo_posa: 30,
  imballo: 0, viaggio: 0, materiali_vari: 0, altro: 0,
}

describe('calcolaVetrina', () => {
  it('materiali dal motore, minuti a mano, formula dei rilievi FP', () => {
    const r = calcolaVetrina(E.defaultProject(), { taglio: 60, assemblaggio: 120 }, profilo)
    expect(r.voce.prezzo.costoLavoro).toBeCloseTo(90, 6)
    expect(r.voce.prezzo.costoPuro).toBeCloseTo(1595.027112, 5)
    expect(r.voce.prezzo.imponibile).toBeCloseTo(2105.43578784, 5)
    expect(r.voce.righe.reduce((s, x) => s + x.costo, 0)).toBeCloseTo(r.voce.materiali, 6)
    expect(r.voce.ore).toEqual({ taglio: 1, lavorazione: 0, montaggio: 0, assemblaggio: 2, posa: 0 })
    expect(r.voce.profilo).toEqual(profilo)
  })

  it('minuti non numerici, negativi o assenti valgono zero', () => {
    for (const m of [{ taglio: NaN, posa: -5 }, null, { taglio: '12' as unknown as number }]) {
      const r = calcolaVetrina(E.defaultProject(), m, profilo)
      expect(r.voce.prezzo.costoLavoro).toBe(0)
      expect(Number.isFinite(r.voce.prezzo.imponibile)).toBe(true)
    }
  })

  it('un progetto incompleto si apre senza errori', () => {
    const r = calcolaVetrina({ frame: { L: 1000, H: 2200 } }, null, profilo)
    expect(r.calc.cnt).toBeDefined()
    expect(r.calc.layout.cells.length).toBeGreaterThan(0)
  })

  it('stesso input, stesso prezzo', () => {
    const a = calcolaVetrina(E.defaultProject(), { posa: 90 }, profilo)
    const b = calcolaVetrina(E.defaultProject(), { posa: 90 }, profilo)
    expect(a.voce.prezzo.imponibile).toBe(b.voce.prezzo.imponibile)
  })

  it('righe dei materiali per gruppo', () => {
    const r = calcolaVetrina(E.defaultProject(), null, profilo)
    const profili = r.voce.righe.filter(x => x.gruppo === 'profili')
    expect(profili.some(x => x.codice === '40x40x2|sat' && x.unita === 'm')).toBe(true)
    expect(r.voce.righe.some(x => x.codice === 'GUARNIZIONE' && x.gruppo === 'accessori')).toBe(true)
    expect(r.voce.righe.some(x => x.gruppo === 'vetri' && x.unita === 'm²')).toBe(true)
    // l'accessorio "da definire" a prezzo 0 ma quantita' 1 resta; nessuna riga vuota
    expect(r.voce.righe.every(x => x.costo > 0 || x.quantita > 0)).toBe(true)
    expect(r.voce.peso).toBeCloseTo(r.calc.kgProf, 6)
  })
})

describe('descrizione della vetrina', () => {
  it('porta 2 ante di esempio', () => {
    expect(descrizioneSchema(E.defaultProject())).toBe('porta 2 ante')
    expect(tipologiaRiga(E.defaultProject())).toBe('Vetrina inox porta 2 ante 1880x2550')
  })
  it('fisso + porta 2 ante + fisso', () => {
    const p = E.defaultProject(); E.applyPreset(p, 'fpf')
    expect(descrizioneSchema(p)).toBe('fisso + porta 2 ante + fisso')
  })
  it('porta 1 anta + fisso', () => {
    const p = E.defaultProject(); E.applyPreset(p, 'pf')
    expect(descrizioneSchema(p)).toBe('porta 1 anta + fisso')
  })
})

describe('profiloConPercentuali', () => {
  it('le percentuali del progetto sostituiscono quelle del profilo', () => {
    expect(profiloConPercentuali(profilo, { utile: 0.35 }).utile).toBe(0.35)
    expect(profiloConPercentuali(profilo, null)).toEqual(profilo)
  })
})

describe('barreVetrina', () => {
  it('barre intere per codice profilo, come le righe dei materiali', () => {
    const r = calcolaVetrina(E.defaultProject(), null, profilo)
    const b = barreVetrina(r.calc)
    expect(b.reduce((s, x) => s + x.barre, 0)).toBe(15)
    for (const x of b) expect(r.voce.righe.some(riga => riga.codice === x.codice)).toBe(true)
  })
  it('stesso codice in piu vetrine: le barre si sommano', () => {
    const r = calcolaVetrina(E.defaultProject(), null, profilo)
    const b = barreVetrina(r.calc, r.calc)
    expect(b.reduce((s, x) => s + x.barre, 0)).toBe(30)
  })
})

describe('prezzoUnitarioRiga', () => {
  it('arrotonda al centesimo: lo stesso prezzo a video e nel preventivo', () => {
    expect(prezzoUnitarioRiga(1234.565)).toBe(1234.57)
    expect(prezzoUnitarioRiga(1234.565) * 3).toBeCloseTo(3703.71, 10)
  })
})

describe('tipologiaRiga con il materiale', () => {
  it('ferro: «Vetrina in ferro»; inox come prima', () => {
    expect(tipologiaRiga(E.defaultProject(), 'ferro')).toBe('Vetrina in ferro porta 2 ante 1880x2550')
    expect(tipologiaRiga(E.defaultProject(), 'inox')).toBe('Vetrina inox porta 2 ante 1880x2550')
  })
})
