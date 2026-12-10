import { describe, expect, it } from 'vitest'
import { accessoriPerSerie, serieDaMostrare } from './rilievo-serie'
import type { ElencoSerieAccessori, NomiSerie } from '@/types/rilievo-serie'

const nomi: NomiSerie = new Map([
  [10, { nome: 'S70', descrizione: 'Battente' }],
  [20, { nome: 'S90', descrizione: null }],
  [30, { nome: 'SLIDE', descrizione: 'Scorrevole' }],
])

const voce = (id: string, codice: string, descrizione: string | null, ordine = 0) =>
  ({ id, codice, serieAccessorio: '', descrizione, ordine })

const elenco: ElencoSerieAccessori = {
  serie: [
    { id: 'a', serieFpId: 20, ordine: 1 },
    { id: 'b', serieFpId: 10, ordine: 0 },
  ],
  cartelle: [
    { id: 'c2', serieFpId: 10, nome: 'Cerniere', ordine: 1, voci: [voce('v3', 'CER1', 'Cerniera')] },
    { id: 'c1', serieFpId: 10, nome: 'Maniglie', ordine: 0, voci: [voce('v2', 'MAN2', 'Maniglia DK', 1), voce('v1', 'MAN1', 'Maniglia base', 0)] },
    { id: 'c3', serieFpId: 20, nome: 'Maniglie 90', ordine: 0, voci: [voce('v4', 'MAN1', 'Maniglia base')] },
    { id: 'c4', serieFpId: 20, nome: 'Vuota', ordine: 1, voci: [] },
    { id: 'c5', serieFpId: 30, nome: 'Carrelli', ordine: 0, voci: [voce('v5', 'CAR', 'Carrello')] },
  ],
}

describe('serieDaMostrare', () => {
  it('attive in ordine, poi quelle della voce non piu\' attive', () => {
    expect(serieDaMostrare(elenco, [30, 20], nomi)).toEqual([
      { fpId: 10, nome: 'S70', descrizione: 'Battente', attiva: true },
      { fpId: 20, nome: 'S90', descrizione: null, attiva: true },
      { fpId: 30, nome: 'SLIDE', descrizione: 'Scorrevole', attiva: false },
    ])
  })
  it('nome mancante', () => {
    expect(serieDaMostrare({ serie: [], cartelle: [] }, [12], new Map())).toEqual([
      { fpId: 12, nome: 'Serie 12', descrizione: null, attiva: false },
    ])
  })
})

describe('accessoriPerSerie', () => {
  it('nessuna serie accesa = niente', () => {
    expect(accessoriPerSerie(elenco, [], '', nomi)).toEqual([])
  })
  it('solo le serie accese, nell\'ordine delle attive, cartelle e voci in ordine', () => {
    const g = accessoriPerSerie(elenco, [20, 10], '', nomi)
    expect(g.map(x => x.nomeSerie)).toEqual(['S70', 'S90'])
    expect(g[0].cartelle.map(c => c.nome)).toEqual(['Maniglie', 'Cerniere'])
    expect(g[0].cartelle[0].voci.map(v => v.codice)).toEqual(['MAN1', 'MAN2'])
    // senza testo restano anche le cartelle vuote
    expect(g[1].cartelle.map(c => c.nome)).toEqual(['Maniglie 90', 'Vuota'])
  })
  it('serie accesa non piu\' attiva in coda', () => {
    const g = accessoriPerSerie(elenco, [30, 10], '', nomi)
    expect(g.map(x => x.serieFpId)).toEqual([10, 30])
  })
  it('stesso accessorio in due cartelle: compare in entrambe', () => {
    const g = accessoriPerSerie(elenco, [10, 20], 'MAN1', nomi)
    expect(g.flatMap(x => x.cartelle.flatMap(c => c.voci.map(v => v.id)))).toEqual(['v1', 'v4'])
  })
  it('ricerca senza maiuscole e spazi, cartelle senza risultati tolte', () => {
    const g = accessoriPerSerie(elenco, [10, 20], '  mAniGLIA dk ', nomi)
    expect(g).toEqual([{ serieFpId: 10, nomeSerie: 'S70', cartelle: [{ id: 'c1', nome: 'Maniglie', voci: [voce('v2', 'MAN2', 'Maniglia DK', 1)] }] }])
  })
})

describe('cartelle generiche (senza serie)', () => {
  const conGeneriche: ElencoSerieAccessori = {
    ...elenco,
    cartelle: [
      ...elenco.cartelle,
      { id: 'g2', serieFpId: null, nome: 'Siliconi', ordine: 1, voci: [voce('v7', 'SIL', 'Silicone trasparente')] },
      { id: 'g1', serieFpId: null, nome: 'Kit generici', ordine: 0, voci: [voce('v6', 'KIT1', 'Kit maniglia universale')] },
    ],
  }
  it('compaiono per prime, anche senza serie accese', () => {
    expect(accessoriPerSerie(conGeneriche, [], '', nomi)).toEqual([
      { serieFpId: null, nomeSerie: 'Generici (tutte le serie)', cartelle: [
        { id: 'g1', nome: 'Kit generici', voci: [voce('v6', 'KIT1', 'Kit maniglia universale')] },
        { id: 'g2', nome: 'Siliconi', voci: [voce('v7', 'SIL', 'Silicone trasparente')] },
      ] },
    ])
    expect(accessoriPerSerie(conGeneriche, [10], '', nomi).map(g => g.nomeSerie)).toEqual(['Generici (tutte le serie)', 'S70'])
  })
  it('la ricerca vale anche per le generiche', () => {
    const g = accessoriPerSerie(conGeneriche, [10], 'silicone', nomi)
    expect(g.map(x => x.cartelle.map(c => c.id))).toEqual([['g2']])
  })
  it('senza cartelle generiche non compare il gruppo', () => {
    expect(accessoriPerSerie(elenco, [], '', nomi)).toEqual([])
  })
})

