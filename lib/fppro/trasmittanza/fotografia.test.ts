import { describe, expect, it } from 'vitest'
import { creaFotografia, differenzeDaOggi, type VoceDaFotografare } from './fotografia'
import type { EsitoVoceTrasmittanza } from './voce'

const esito = (uw: number): Extract<EsitoVoceTrasmittanza, { ok: true }> => ({
  ok: true, uw, numeratore: uw * 2, denominatore: 2, incroci: [], avvisi: [],
  grandezze: { ag: 1.5, ap: 0, af: 0.5, lg: 5, lp: 0, ug: 1.1, up: 0, uf: 1.9, psiG: 0.11, psiP: 0 },
})
const voce = (numero: number, uw: number): VoceDaFotografare => ({
  numero, descrizione: `Voce ${numero}`, serie: 'AL_62UP', L: 1200, H: 1400, quantita: 1,
  esito: esito(uw), parametri: { ug: 1.1, bassoEmissivo: true, canalinaCalda: false },
})
const base = {
  creato: '2026-12-18T10:00:00.000Z',
  cliente: { tipo: 'privato' as const, nome: 'Mario', cognome: 'Rossi', ragione_sociale: null, telefono: null, email: null, indirizzo: null, cantiere: 'Via Roma 1' },
  comune: 'Cesena', zona: 'E' as const,
  azienda: { ragioneSociale: 'ALM', indirizzo: 'Via X', piva: '123', logo: null },
  voci: [voce(1, 1.25), voce(2, 1.3)], sincronizzazione: '2026-12-18T09:00:00.000Z',
}

describe('creaFotografia', () => {
  it('cliente come Nome Cognome, limite e fonte della zona', () => {
    const f = creaFotografia(base)
    expect(f.cliente).toBe('Mario Rossi')
    expect(f.cantiere).toBe('Via Roma 1')
    expect(f.limite).toBe(1.3)
    expect(f.fonteLimiti).toContain('6 agosto 2020')
    expect(f.versione).toBe(1)
  })
})

describe('differenzeDaOggi', () => {
  const f = creaFotografia(base)
  it('Uw cambiato su una voce', () => {
    const oggi = new Map<number, EsitoVoceTrasmittanza>([[1, esito(1.25)], [2, esito(1.32)]])
    expect(differenzeDaOggi(f, oggi)).toEqual(['Voce 2: oggi 1,32 invece di 1,30'])
  })
  it('uguale: nessuna differenza', () => {
    expect(differenzeDaOggi(f, new Map([[1, esito(1.25)], [2, esito(1.3)]]))).toEqual([])
  })
  it('voce oggi bloccata o sparita', () => {
    expect(differenzeDaOggi(f, new Map([[1, { ok: false, motivi: ['x'] }]]))).toEqual([
      'Voce 1: oggi non calcolabile', 'Voce 2: oggi non calcolabile',
    ])
  })
})
