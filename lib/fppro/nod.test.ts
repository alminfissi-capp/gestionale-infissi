import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { coppieNod, valoreNod, type CoppiaNod } from './nod'

// Tre record veri di GLASSES.NOD (archivio EDILSIDER), copiati tali e quali.
const estratto = new Uint8Array(readFileSync(join(__dirname, '__fixtures__', 'glasses-estratto.nod')))

describe('coppieNod: record profilo + riempimento dei NOD di FP PRO', () => {
  const coppie = coppieNod(estratto)
  it('tre record', () => expect(coppie).toHaveLength(3))
  it('anta PLANET CVI con vetro 33.1/22/33.1: +8,5 (il vetro sta dentro la luce)', () => {
    expect(coppie[0]).toEqual({ profilo: 'AL_62UP\\UP61851.DXF', riempimento: 'GLASSES\\33.1_22_33.1SA.DXF', valore: 8.5 })
  })
  it('anta SLIDE80 con vetro 33.1/10/33.1: -12 (il vetro entra 12 mm nel profilo)', () => {
    expect(coppie[1]).toEqual({ profilo: 'AL_SLIDE\\TT8011.DXF', riempimento: 'GLASSES\\33.1_10_33.1S.DXF', valore: -12 })
  })
  it('fermavetro PL1418: -15', () => expect(coppie[2].valore).toBe(-15))
  it('nessun record in un file vuoto o rovinato', () => {
    expect(coppieNod(new Uint8Array(0))).toEqual([])
    expect(coppieNod(new TextEncoder().encode('FILE_VERSION=0005 niente'))).toEqual([])
  })
  it('solo le coppie con un vetro o un pannello', () => {
    const copia = estratto.slice()
    // Rinomina il vetro del primo record in un profilo: il record non vale piu'.
    const testo = new TextDecoder('latin1').decode(copia)
    const i = testo.indexOf('GLASSES\\33.1_22_33.1SA.DXF')
    copia.set(new TextEncoder().encode('AL_62UP'), i)
    expect(coppieNod(copia).map(c => c.profilo)).toEqual(['AL_SLIDE\\TT8011.DXF', 'AL_COM\\PL1418.DXF'])
  })
})

describe('valoreNod: un solo valore per coppia, altrimenti nulla', () => {
  const righe: CoppiaNod[] = [
    { profilo: 'A\\P.DXF', riempimento: 'GLASSES\\V.DXF', valore: -15 },
    { profilo: 'A\\P.DXF', riempimento: 'GLASSES\\V.DXF', valore: -15.0001 },
    { profilo: 'A\\Q.DXF', riempimento: 'GLASSES\\V.DXF', valore: -6 },
    { profilo: 'A\\Q.DXF', riempimento: 'GLASSES\\V.DXF', valore: -6.0419 },
  ]
  it('doppioni uguali al centesimo: un valore', () => expect(valoreNod(righe, 'a\\p.dxf', 'glasses\\v.dxf')).toEqual({ valore: -15 }))
  it('doppioni diversi: ambiguo', () => expect(valoreNod(righe, 'A\\Q.DXF', 'GLASSES\\V.DXF')).toEqual({ ambiguo: [-6.04, -6] }))
  it('coppia assente: null', () => expect(valoreNod(righe, 'A\\R.DXF', 'GLASSES\\V.DXF')).toBeNull())
})
