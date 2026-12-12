import { describe, expect, it } from 'vitest'
import { leggiNumero, percorsiImmaginiInox, prossimoOrdine } from '@/lib/inox/campi'

describe('leggiNumero (campi numerici dell\'editor e del listino)', () => {
  it('virgola come punto, testo non valido = scarta', () => {
    expect(leggiNumero('12,5', {})).toEqual({ valore: 12.5 })
    expect(leggiNumero('abc', {})).toBe('scarta')
  })
  it('vuoto: null se ammesso, altrimenti scarta', () => {
    expect(leggiNumero('  ', { vuotoNull: true })).toEqual({ valore: null })
    expect(leggiNumero('', {})).toBe('scarta')
  })
  it('prezzi: niente negativi', () => {
    expect(leggiNumero('-5', { nonNegativo: true })).toEqual({ valore: 0 })
    expect(leggiNumero('-5', {})).toEqual({ valore: -5 })
  })
})

describe('prossimoOrdine', () => {
  it('dopo il massimo, anche con buchi o doppioni', () => {
    expect(prossimoOrdine([])).toBe(1)
    expect(prossimoOrdine([1, 4, 4, 2])).toBe(5)
  })
})

describe('percorsiImmaginiInox', () => {
  const base = 'https://x.supabase.co/storage/v1/object/public/preventivi-allegati/'
  it('solo i disegni inox della propria organizzazione', () => {
    expect(percorsiImmaginiInox([
      `${base}org1/inox/a.png`, `${base}org2/inox/b.png`, `${base}org1/icone/c.png`, null, 'https://altro.it/org1/inox/d.png',
    ], 'org1')).toEqual(['org1/inox/a.png'])
  })
})
