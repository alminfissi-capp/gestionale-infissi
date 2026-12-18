import { describe, expect, it } from 'vitest'
import { cercaUf, type RigaIncrocio } from './incroci'

const p = (serie: string, ...codici: string[]) => codici.map(codice => ({ serie, codice }))
// Righe vere di termotrasmprofcomb (archivio edilsider, 2026-12-18)
const righe: RigaIncrocio[] = [
  { fp_id: 12300, uf: 3.42, profili: [{ serie: 'AL_SL65', codice: null }], binario: 0 },
  { fp_id: 12431, uf: 7, profili: [{ serie: 'AL_30MM', codice: null }], binario: 0 },
  { fp_id: 12601, uf: 3.57, profili: p('AL_SL65', 'TT6611', 'SL20613A', 'SL20613A'), binario: 0 },
  { fp_id: 12602, uf: 3.5, profili: p('AL_SL65', 'TT6603A', 'TT6611'), binario: 0 },
  { fp_id: 14869, uf: 3.48, profili: p('AL_SL65', 'TT6603A', 'TT6611'), binario: 1 },
  { fp_id: 14870, uf: 3.52, profili: p('AL_SL65', 'TT6603A', 'TT6611'), binario: 3 },
  { fp_id: 14881, uf: 3.47, profili: p('AL_SL65', 'TT6611', 'TT6603A', 'TT6629'), binario: 3 },
  { fp_id: 14872, uf: 3.4, profili: p('AL_SL65', 'TT6611', 'TT6603A', 'TT6629'), binario: 3 },
]

describe('cercaUf come GET_TTPROFILI di FP PRO', () => {
  it('incrocio nell ordine dato', () =>
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6603A', 'TT6611'), binario: 0 })).toMatchObject({ uf: 3.5, origine: 'incrocio', fpId: 12602 }))
  it('incrocio nell ordine inverso', () =>
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6611', 'TT6603A'), binario: 0 })).toMatchObject({ uf: 3.5, fpId: 12602 }))
  it('il binario distingue: esterno 3,52, interno 3,48', () => {
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6603A', 'TT6611'), binario: 3 })).toMatchObject({ uf: 3.52 })
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6611', 'TT6603A'), binario: 1 })).toMatchObject({ uf: 3.48 })
  })
  it('codici senza maiuscole/minuscole', () =>
    expect(cercaUf(righe, { profili: p('AL_SL65', 'tt6603a', 'TT6611'), binario: 0 })).toMatchObject({ uf: 3.5 }))
  it('stessa lunghezza: 2 profili non trovano la riga da 3', () =>
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6611', 'SL20613A'), binario: 0 })).toMatchObject({ origine: 'serie', uf: 3.42 }))
  it('righe doppie con Uf diversi: la prima per pkid (MySQL senza ORDER BY) con avviso', () => {
    const r = cercaUf(righe, { profili: p('AL_SL65', 'TT6611', 'TT6603A', 'TT6629'), binario: 3 })
    expect(r).toMatchObject({ uf: 3.4, fpId: 14872 })
    expect('avviso' in r && r.avviso).toContain('3,47')
  })
  it('senza incrocio: Uf della serie del primo profilo', () =>
    expect(cercaUf(righe, { profili: p('AL_SL65', 'TT6603A', 'XX1'), binario: 0 })).toMatchObject({ uf: 3.42, origine: 'serie', fpId: 12300 }))
  it('Uf 7 di serie: segnaposto, blocca', () => {
    const r = cercaUf(righe, { profili: p('AL_30MM', 'A1', 'A2'), binario: 0 })
    expect('bloccato' in r && r.bloccato).toContain('segnaposto')
  })
  it('nessuna riga: blocca con i codici', () => {
    const r = cercaUf(righe, { profili: p('AL_99', 'Z1', 'Z2'), binario: 0 })
    expect('bloccato' in r && r.bloccato).toContain('Z1')
  })
})
