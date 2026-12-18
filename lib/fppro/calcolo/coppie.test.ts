import { describe, expect, it } from 'vitest'
import { accostamentiDaCampione, applicaAccostamenti } from './accostamenti'
import { aggiungiCoppie, componiAccostamenti, coppieDaCampione, type CercaNodCoppia, type DizionarioCoppie } from './coppie'
import { LARGHEZZE_PREDEFINITE, pezziECampi } from './geometria'
import type { NodoStruttura, PezzoStruttura } from '../strutture-xml'

const pezzo = (tipo: number, dxf: string, indice = 0, reale?: PezzoStruttura['reale']): PezzoStruttura =>
  ({ tipo, dxf, serie: 'AL_62UP', indice, ...(reale ? { reale } : {}) })
const nodo = (tipo: number, codice: number, pezzi: PezzoStruttura[], figli: NodoStruttura[] = [], elementi = 1): NodoStruttura =>
  ({ tipo, codice, elementi, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi, accessori: [], kit: [], figli })

// Sezioni come i DXF: telai UP61833 vista 50 e UP61802 vista 28, anta UP61851 vista 28.
const sezione = (dxf: string) => (dxf.includes('UP61833') ? { vista: 50, aletta: 0 }
  : dxf.includes('UP61802') || dxf.includes('UP61851') ? { vista: 28, aletta: 0 } : null)
const VETRO = 'GLASSES\\33_20_33S+A.DXF'
// NOD: anta UP61851 + vetro = 8,5 (PLANET CVI); telaio UP61802 + anta UP61851 = 11,512.
const nodVetro = (p: string, v: string) => (p.endsWith('UP61851.DXF') && v === VETRO ? { valore: 8.5 } : null)
const nodProfili: CercaNodCoppia = (a, b) => (a.endsWith('UP61802.DXF') && b.endsWith('UP61851.DXF') ? { valore: 11.512 } : null)

// PLANET62UPCVI PF2A di 11-2026G voce 3 (1480 x 2410) come la scrive FP PRO nel file JOB.
function campione(telaio = 'AL_62UP\\UP61833.DXF'): NodoStruttura[] {
  const anta = (i: number, x0: number) => [
    pezzo(8090, 'AL_62UP\\UP61851.DXF', i, { x: x0, y: 2348.5, l: 28, h: 2287 }),
    pezzo(8090, 'AL_62UP\\UP61851.DXF', i, { x: x0, y: 2348.5, l: 658.45, h: 28 }),
    pezzo(8090, 'AL_62UP\\UP61851.DXF', i, { x: x0 + 630.45, y: 2348.5, l: 28, h: 2287 }),
    pezzo(8090, 'AL_62UP\\UP61851.DXF', i, { x: x0, y: 89.5, l: 658.45, h: 28 }),
  ]
  const vetro = (codice: number) => nodo(8650, codice, [pezzo(8510, VETRO, 0, { x: 0, y: 0, l: 585.45, h: 2214 })])
  const telai = Array.from({ length: 4 }, () => pezzo(8050, telaio))
  return [nodo(8600, 1, telai, [nodo(8610, 2, [...anta(0, 61.5), ...anta(1, 760.05)], [vetro(3), vetro(4)], 2)])]
}
const misure = { L: 1480, H: 2410, L0: 1480, H0: 2410, quote: {} }
const nodVetroNum = (p: string, v: string) => { const x = nodVetro(p, v); return x ? x.valore : null }

function dizionario(): DizionarioCoppie {
  const acc = accostamentiDaCampione(campione(), { L: 1480, H: 2410 }, LARGHEZZE_PREDEFINITE, sezione)
  const diz: DizionarioCoppie = {}
  aggiungiCoppie(diz, coppieDaCampione(campione(), acc, { L: 1480, H: 2410 }, LARGHEZZE_PREDEFINITE, sezione, nodVetroNum))
  return diz
}

describe('accostamenti per coppia di profili', () => {
  it('impara bordo telaio + anta, fuga e luce dell\'anta (indipendente dal vetro)', () => {
    const diz = dizionario()
    expect(diz['A|UP61833|UP61851']).toEqual({ 11.5: 4 })
    expect(diz['F|UP61851|-|UP61851|2|UP61833']).toEqual({ 40.1: 1 })
    // 658,45 - 585,45 - 8,5 - 8,5 = 56: come in tutte le commesse con UP61851
    expect(diz['S|v|UP61851/UP61851']).toEqual({ 56: 2 })
    expect(diz['S|h|UP61851/UP61851']).toEqual({ 56: 2 })
  })

  it('sulla stessa combinazione ricompone gli accostamenti di FP PRO', () => {
    const vero = accostamentiDaCampione(campione(), { L: 1480, H: 2410 }, LARGHEZZE_PREDEFINITE, sezione)
    const r = componiAccostamenti(campione(), misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)
    if (!('nodi' in r)) throw new Error(r.mancanti.join('; '))
    expect(r.nodi[2].ante).toEqual(vero[2].ante)
    expect(r.nodi[3].riempimento).toEqual(vero[3].riempimento)
  })

  it('telaio mai usato con quell\'anta: accostamento dal NOD, vetro dalla luce dell\'anta', () => {
    const r = componiAccostamenti(campione('AL_62UP\\UP61802.DXF'), misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)
    if (!('nodi' in r)) throw new Error(r.mancanti.join('; '))
    expect(r.nodi[2].ante).toEqual({ sx: 11.51, dx: 11.51, alto: 11.51, basso: 11.51, fuga: 40.1 })
    // Il vetro resta la luce dell'anta (larghezza anta - 56) meno i NOD: anta piu' larga di 2 x 22 mm
    const { campi } = pezziECampi(applicaAccostamenti(campione('AL_62UP\\UP61802.DXF'), r.nodi), misure, LARGHEZZE_PREDEFINITE, sezione)
    const anta = (1480 - 2 * 28 - 2 * 11.51 - 40.1) / 2
    expect(campi[0].l).toBeCloseTo(anta - 56 - 17, 6)
  })

  it('vetro della struttura segnaposto: si compone col vetro scelto in cantiere', () => {
    const segnaposto = campione()
    for (const f of segnaposto[0].figli[0].figli) f.pezzi[0].dxf = 'GLASSES\\ESCL_VET_SP_VT_32MM.DXF'
    expect(componiAccostamenti(segnaposto, misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)).toHaveProperty('mancanti')
    const r = componiAccostamenti(segnaposto, misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro, () => VETRO)
    if (!('nodi' in r)) throw new Error(r.mancanti.join('; '))
    expect(r.nodi[3].riempimento).toEqual({ l: 17, h: 17, vetro: VETRO })
  })

  it('luce mai vista per quella coppia: somma dei due lati noti', () => {
    const diz = dizionario()
    delete diz['S|h|UP61851/UP61851']
    const vero = accostamentiDaCampione(campione(), { L: 1480, H: 2410 }, LARGHEZZE_PREDEFINITE, sezione)
    const r = componiAccostamenti(campione(), misure, LARGHEZZE_PREDEFINITE, sezione, diz, nodProfili, nodVetro)
    if (!('nodi' in r)) throw new Error(r.mancanti.join('; '))
    // S|v UP61851/UP61851 = 56: 28 per lato, anche in altezza
    expect(r.nodi[3].riempimento?.h).toBe(vero[3].riempimento?.h)
  })

  it('coppia mai vista e assente nei NOD: bloccata con il motivo', () => {
    const r = componiAccostamenti(campione('AL_62UP\\UP61810.DXF'), misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)
    expect(r).toEqual({ mancanti: ['Profilo UP61810 con anta UP61851 mai accostati in FP PRO'] })
  })

  it('valori diversi nelle commesse: vale il NOD solo se e\' uno di quelli', () => {
    const diz = { ...dizionario(), 'A|UP61802|UP61851': { 11.51: 5, '-16.29': 1 } }
    const r = componiAccostamenti(campione('AL_62UP\\UP61802.DXF'), misure, LARGHEZZE_PREDEFINITE, sezione, diz, nodProfili, nodVetro)
    expect('nodi' in r && r.nodi[2].ante?.sx).toBe(11.51)
    const senzaNod = componiAccostamenti(campione('AL_62UP\\UP61802.DXF'), misure, LARGHEZZE_PREDEFINITE, sezione, diz, () => null, nodVetro)
    expect(senzaNod).toEqual({ mancanti: ['Accostamento UP61802 con anta UP61851 con valori diversi nelle commesse di FP PRO'] })
  })

  it('valori entro un decimo contano come uno: vince il piu\' frequente', () => {
    const diz = { ...dizionario(), 'A|UP61833|UP61851': { 11.5: 4, 11.56: 1 } }
    const r = componiAccostamenti(campione(), misure, LARGHEZZE_PREDEFINITE, sezione, diz, nodProfili, nodVetro)
    expect('nodi' in r && r.nodi[2].ante?.sx).toBe(11.5)
  })

  it('scorrevoli e profili aggiunti 8781/8782 non si compongono', () => {
    const scorr = campione(); scorr[0].figli[0].tipo = 8620
    expect(componiAccostamenti(scorr, misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)).toHaveProperty('mancanti')
    const agg = campione(); agg[0].figli.push(nodo(8781, 9, [pezzo(8781, 'AL_COM\\1121.DXF')]))
    expect(componiAccostamenti(agg, misure, LARGHEZZE_PREDEFINITE, sezione, dizionario(), nodProfili, nodVetro)).toHaveProperty('mancanti')
  })
})
