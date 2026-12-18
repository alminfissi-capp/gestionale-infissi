import { describe, expect, it } from 'vitest'
import type { NodoStruttura, PezzoStruttura } from '../strutture-xml'
import { applicaFermavetri, dxfDaCodiceFp, fermavetroDaRegola, regoleDaTabella } from './fermavetri'

const pezzo = (tipo: number, dxf: string, indice = 0): PezzoStruttura => ({ tipo, dxf, serie: dxf.split('\\')[0], indice })
const nodo = (tipo: number, codice: number, pezzi: PezzoStruttura[], figli: NodoStruttura[] = [], extra: Partial<NodoStruttura> = {}): NodoStruttura => ({
  tipo, codice, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi, accessori: [], kit: [], figli, ...extra,
})

const RETTO = '3E36891D4D715E9F960E90B3236F9E53'
const ES40 = 'E51470B34FC8CA555AA757948A74A3FA'
// Estratto vero di combinazioniriempimenti (FERMAVETRO RETTO PL62 e VETRO A FERMAVETRO ES40)
const regole = regoleDaTabella([
  { gruppo: RETTO, spessore: 26, spazio: 58.5, fermavetro: 'AL_COM|PL1425' },
  { gruppo: RETTO, spessore: 33, spazio: 58.5, fermavetro: 'AL_COM|PL1418' },
  { gruppo: RETTO, spessore: 35, spazio: 58.5, fermavetro: 'AL_COM|PL1418' },
  { gruppo: RETTO, spessore: 35, spazio: 66.5, fermavetro: 'AL_COM|PL1425' },
  { gruppo: ES40, spessore: 10, spazio: 35.5, fermavetro: 'ED_ES40|ES4039' },
  { gruppo: ES40, spessore: 11, spazio: 35.5, fermavetro: 'ED_ES40|ES3379' },
], { 'AL_62UP\\UP61817.DXF': 58.5, 'ED_ES40\\ES4312.DXF': 11 })

// Porta PLANET: anta UP61817, nodo del vetro col gruppo, fermavetro PL1425 e vetro da 26
const porta = () => [nodo(8600, 1, [pezzo(8050, 'AL_62UP\\UP61810.DXF')], [
  nodo(8610, 3, [pezzo(8090, 'AL_62UP\\UP61817.DXF'), pezzo(8150, 'AL_62UP\\UP61713.DXF')], [
    nodo(8650, 12, [pezzo(8180, 'AL_COM\\PL1425.DXF'), pezzo(8180, 'AL_COM\\PL1425.DXF'), pezzo(8510, 'GLASSES\\ESCL_VET_SP_VT_26MM.DXF')],
      [nodo(-1, 13, [])], { gruppoRiempimento: RETTO }),
  ]),
])]
const fermavetriDi = (a: NodoStruttura[]) => a[0].figli[0].figli[0].pezzi.filter(p => p.tipo === 8180).map(p => p.dxf)

describe('fermavetro secondo lo spessore del vetro (combinazioniriempimenti di FP PRO)', () => {
  it('codice di FP in percorso DXF', () => {
    expect(dxfDaCodiceFp('AL_COM|PL1425')).toBe('AL_COM\\PL1425.DXF')
    expect(dxfDaCodiceFp('')).toBe('')
  })

  it('spessore arrotondato all\'intero piu\' vicino e spazio utile del profilo', () => {
    expect(fermavetroDaRegola(regole, RETTO, 34.8, [58.5])).toBe('AL_COM\\PL1418.DXF')
    expect(fermavetroDaRegola(regole, RETTO, 32.8, [58.5])).toBe('AL_COM\\PL1418.DXF')
    expect(fermavetroDaRegola(regole, RETTO, 34.8, [66.5])).toBe('AL_COM\\PL1425.DXF')
  })

  it('piu\' spazi nel gruppo e profilo senza uno di quelli: nessuna regola', () => {
    expect(fermavetroDaRegola(regole, RETTO, 35, [42])).toBeNull()
    expect(fermavetroDaRegola(regole, RETTO, 35, [])).toBeNull()
  })

  it('gruppo con un solo spazio: vale per qualunque profilo (ES40 con anta da 11)', () => {
    expect(fermavetroDaRegola(regole, ES40, 10.4, [11])).toBe('ED_ES40\\ES4039.DXF')
  })

  it('vetro scelto piu\' spesso: il fermavetro della struttura diventa quello della regola', () => {
    const a = applicaFermavetri(porta(), { 12: '33.1_22_33.1S' }, { '33.1_22_33.1S': 34.8 }, regole)
    expect(fermavetriDi(a)).toEqual(['AL_COM\\PL1418.DXF', 'AL_COM\\PL1418.DXF'])
    expect(a[0].figli[0].figli[0].pezzi[0].serie).toBe('AL_COM')
  })

  it('senza vetro scelto, spessore sconosciuto o regole assenti l\'albero resta com\'e\'', () => {
    const p = porta()
    expect(applicaFermavetri(p, {}, {}, regole)).toBe(p)
    expect(fermavetriDi(applicaFermavetri(porta(), { 12: 'IGNOTO' }, {}, regole))).toEqual(['AL_COM\\PL1425.DXF', 'AL_COM\\PL1425.DXF'])
    expect(fermavetriDi(applicaFermavetri(porta(), { 12: '33.1_22_33.1S' }, { '33.1_22_33.1S': 34.8 }, null))).toEqual(['AL_COM\\PL1425.DXF', 'AL_COM\\PL1425.DXF'])
  })

  it('spessore senza riga nel gruppo: resta il fermavetro della struttura', () => {
    const a = applicaFermavetri(porta(), { 12: 'X' }, { X: 50 }, regole)
    expect(fermavetriDi(a)).toEqual(['AL_COM\\PL1425.DXF', 'AL_COM\\PL1425.DXF'])
  })
})
