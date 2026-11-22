// lib/cronometro.test.ts
import { describe, it, expect } from 'vitest'
import { dataRoma, fineGiornata, finestreGiorno, istanteRoma, secondiLavorativi } from '@/lib/cronometro'
import type { Chiusura, OrariLavoro, OrarioGiorno } from '@/types/calendario'

const feriale: OrarioGiorno = {
  aperto: true, apertura: '08:00', chiusura: '18:00', pausa_inizio: '13:00', pausa_fine: '14:00',
}
const ORARI: OrariLavoro = [
  feriale, feriale, feriale, feriale, feriale,
  { aperto: true, apertura: '08:00', chiusura: '13:00', pausa_inizio: null, pausa_fine: null },
  { aperto: false, apertura: '08:00', chiusura: '18:00', pausa_inizio: null, pausa_fine: null },
]

const chiusura = (data_inizio: string, data_fine: string, ricorrente = false): Chiusura => ({
  id: 'c', organization_id: 'o', data_inizio, data_fine, descrizione: 'Chiuso', ricorrente, created_at: '',
})

const t = (data: string, ora: string) => istanteRoma(data, ora)
const secondi = (da: [string, string], a: [string, string], chiusure: Chiusura[] = []) =>
  secondiLavorativi(t(...da), t(...a), ORARI, chiusure)

describe('istanteRoma / dataRoma', () => {
  it('l’ora italiana d’inverno è UTC+1', () => {
    expect(new Date(istanteRoma('2026-11-23', '08:00')).toISOString()).toBe('2026-11-23T07:00:00.000Z')
  })
  it('l’ora italiana d’estate è UTC+2', () => {
    expect(new Date(istanteRoma('2026-07-06', '08:00')).toISOString()).toBe('2026-07-06T06:00:00.000Z')
  })
  it('la data è quella italiana anche a mezzanotte e mezza', () => {
    expect(dataRoma(Date.parse('2026-11-22T23:30:00Z'))).toBe('2026-11-23')
  })
})

describe('finestreGiorno', () => {
  it('un feriale con pausa ha due finestre', () => {
    expect(finestreGiorno('2026-11-23', ORARI, [])).toEqual([
      { inizio: t('2026-11-23', '08:00'), fine: t('2026-11-23', '13:00') },
      { inizio: t('2026-11-23', '14:00'), fine: t('2026-11-23', '18:00') },
    ])
  })
  it('il sabato senza pausa ne ha una', () => {
    expect(finestreGiorno('2026-11-28', ORARI, [])).toHaveLength(1)
  })
  it('la domenica non ne ha', () => {
    expect(finestreGiorno('2026-11-22', ORARI, [])).toEqual([])
  })
})

describe('secondiLavorativi', () => {
  it('partito prima dell’apertura conta dalle 8', () => {
    expect(secondi(['2026-11-23', '07:50'], ['2026-11-23', '10:00'])).toBe(7200)
  })
  it('la pausa pranzo non conta', () => {
    expect(secondi(['2026-11-23', '12:30'], ['2026-11-23', '14:30'])).toBe(3600)
  })
  it('la notte non conta', () => {
    expect(secondi(['2026-11-23', '08:00'], ['2026-11-24', '08:00'])).toBe(32400)
  })
  it('dopo la chiusura non conta', () => {
    expect(secondi(['2026-11-23', '19:00'], ['2026-11-23', '20:00'])).toBe(0)
  })
  it('la domenica non conta', () => {
    expect(secondi(['2026-11-22', '09:00'], ['2026-11-22', '11:00'])).toBe(0)
  })
  it('un giorno di chiusura non conta', () => {
    expect(secondi(['2026-11-23', '08:00'], ['2026-11-23', '18:00'], [chiusura('2026-11-23', '2026-11-23')])).toBe(0)
  })
  it('il lunedì dopo il cambio dell’ora conta 9 ore', () => {
    expect(secondi(['2026-10-26', '08:00'], ['2026-10-26', '18:00'])).toBe(32400)
  })
  it('un intervallo rovesciato vale zero', () => {
    expect(secondi(['2026-11-23', '10:00'], ['2026-11-23', '09:00'])).toBe(0)
  })
})

describe('fineGiornata', () => {
  it('di sabato è alle 13', () => {
    expect(fineGiornata(t('2026-11-28', '09:00'), ORARI, [])).toBe(t('2026-11-28', '13:00'))
  })
  it('partito dopo la chiusura è l’istante stesso', () => {
    expect(fineGiornata(t('2026-11-23', '19:00'), ORARI, [])).toBe(t('2026-11-23', '19:00'))
  })
  it('di domenica è l’istante stesso', () => {
    expect(fineGiornata(t('2026-11-22', '09:00'), ORARI, [])).toBe(t('2026-11-22', '09:00'))
  })
})
