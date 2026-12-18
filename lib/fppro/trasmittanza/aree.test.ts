import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { XMLParser } from 'fast-xml-parser'
import { OPZIONI_XML, strutturaDaXml } from '../strutture-xml'
import { commessaFp } from '../__fixtures__/commesse'
import { LARGHEZZE_PREDEFINITE, pezziECampi } from '../calcolo/geometria'
import { accostamentiDaCampione, applicaAccostamenti, firmaProfili } from '../calcolo/accostamenti'
import { codiceDaDxf } from '../calcolo/voce'
import { areeVoce, areaVetroFp, INCASSO_VETRO_FP, type AreeVoce } from './aree'

const ekos = strutturaDaXml(new XMLParser(OPZIONI_XML).parse(
  new TextDecoder('windows-1252').decode(readFileSync(join(__dirname, '..', '__fixtures__', 'ekos-2-ante.str.xml'))),
))
const vista50 = () => ({ vista: 50, aletta: 0 })

describe('bordi della voce (sezioni per l Uf)', () => {
  const { bordi } = pezziECampi(ekos.albero, { L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {} }, LARGHEZZE_PREDEFINITE, vista50)
  it('finestra 2 ante: 3 bordi esterni per anta e 1 centrale', () => expect(bordi).toHaveLength(7))
  it('bordo centrale anta + riporto + anta, una volta sola', () => {
    const centrali = bordi.filter(b => b.codici.length === 3)
    expect(centrali).toHaveLength(1)
    expect(centrali[0].codici).toEqual(['ES24500319', 'ES24500506', 'ES24500319'])
    expect(centrali[0].larghezza).toBe(150)
  })
  it('bordi esterni dal telaio verso l anta, come li salva FP PRO', () => {
    for (const b of bordi.filter(b => b.codici.length === 2)) expect(b.codici).toEqual(['ES24500170', 'ES24500319'])
  })
  it('battente: binario 0', () => expect(bordi.every(b => b.binario === 0)).toBe(true))
})

const conSezioni = (nome: string) => {
  const { dati, struttura } = commessaFp(nome)
  const sez = new Map(dati.anagrafica.sezioni.map(s => [s.codice, s]))
  const sezione = (codice: string) => sez.get(codice) ?? null
  const nodi = accostamentiDaCampione(struttura.albero, { L: dati.l, H: dati.h }, LARGHEZZE_PREDEFINITE, dxf => sezione(codiceDaDxf(dxf)))
  const input = {
    albero: struttura.albero, L: dati.l, H: dati.h, L0: dati.l, H0: dati.h, quote: {},
    accostamenti: [{ profili: firmaProfili(struttura.albero), nodi }],
  }
  return { dati, input, sezione }
}

describe('areeVoce', () => {
  it('170-26G senza posizioni reali delle ante nel JOB: bloccata, non stimata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, sezione)
    expect('bloccato' in r && r.bloccato.join()).toContain('accostamenti')
  })
  it('170-26G con le ante accostate: Ag + Af = L x H, binari diversi, bordo centrale binario 0', () => {
    const { dati, input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione) as AreeVoce
    expect('bloccato' in r).toBe(false)
    expect(r.ag + r.ap + r.af).toBeCloseTo(dati.l * dati.h / 1e6, 6)
    expect(r.vetri).toBe(2)
    const binari = new Set(r.bordi.filter(b => b.codici[0].startsWith('TT8002')).map(b => b.binario))
    expect(binari).toEqual(new Set([1, 3]))
    expect(r.bordi.filter(b => b.codici.filter(c => c === 'TT8011').length === 2).map(b => b.binario)).toEqual([0])
  })
  it('172-26G porta con pannelli: bloccata finche\' l area del pannello di FP non e\' verificata', () => {
    const { input, sezione } = conSezioni('172-26G')
    const r = areeVoce(input, sezione)
    expect('bloccato' in r && r.bloccato.join()).toContain('pannell')
  })
  it('Ag dalle misure di taglio dei vetri (non dalla zona fra i profili), Af = L x H - Ag', () => {
    const { dati, input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione) as AreeVoce
    const albero = applicaAccostamenti(input.albero, nodi)
    const { campi } = pezziECampi(albero, input, LARGHEZZE_PREDEFINITE, d => sezione(codiceDaDxf(d)))
    expect(r.ag).toBe(areaVetroFp(campi).ag)
    expect(r.af).toBeCloseTo(dati.l * dati.h / 1e6 - r.ag, 6)
  })
  it('sezione mancante: bloccata col codice', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, c => (c === 'TT8011' ? null : sezione(c)))
    expect('bloccato' in r && r.bloccato.join()).toContain('TT8011')
  })
  it('struttura con ante mai calcolata in FP: bloccata', () => {
    const r = areeVoce({ albero: ekos.albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [] }, vista50)
    expect('bloccato' in r && r.bloccato.join()).toContain('mai calcolata')
  })
})

describe('areeVoce: mai geometria stimata', () => {
  it('nodo anta senza accostamento nella variante: bloccata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const nodi = { ...input.accostamenti[0].nodi }
    for (const k of Object.keys(nodi)) if (nodi[k].ante) delete nodi[k]
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione)
    expect('bloccato' in r && r.bloccato.join()).toContain('accostament')
  })
  it('variante di accostamenti di un altra combinazione di profili: bloccata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce({ ...input, accostamenti: [{ ...input.accostamenti[0], profili: 'ALTRO,PROFILO' }] }, sezione)
    expect('bloccato' in r && r.bloccato.join()).toContain('combinazione di profili')
  })
  it('anta senza profili propri: bloccata', () => {
    const albero = structuredClone(ekos.albero)
    const anta = albero[0].figli[0]
    anta.pezzi = anta.pezzi.filter(p => p.indice !== 1 || p.tipo === 8150)
    const r = areeVoce({ albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [] }, vista50)
    expect('bloccato' in r && r.bloccato.join()).toContain('Anta 2')
  })
})

// Calcoli salvati in FP PRO (105-2024, PLANET62 AL_62UP, vetro 33.1/22/33.1): Ag = somma (vetro - 30) x (vetro - 30).
describe('areaVetroFp: vetro tagliato meno 15 mm per lato, come i calcoli salvati in FP PRO', () => {
  it('incasso 15 mm', () => expect(INCASSO_VETRO_FP).toBe(15))
  it('voce 1: 2 vetri 517,45 x 2748 -> 2,649778', () => {
    expect(areaVetroFp([{ l: 517.45, h: 2748 }, { l: 517.45, h: 2748 }]).ag).toBe(2.649778)
  })
  it('voce 3 (1 anta): 498 x 1708 -> 0,785304', () => expect(areaVetroFp([{ l: 498, h: 1708 }]).ag).toBe(0.785304))
  it('voce 4 (anta + fisso): vetri diversi -> 7,085142', () => {
    expect(areaVetroFp([{ l: 1407, h: 2786 }, { l: 1281, h: 2660 }]).ag).toBe(7.085142)
  })
  it('voce 7 (porta con sopraluce): 2,039568', () => {
    expect(areaVetroFp([{ l: 774, h: 2182 }, { l: 900, h: 534 }]).ag).toBe(2.039568)
  })
  it('perimetro sulla stessa parte in vista (UNI EN ISO 10077-1)', () => {
    expect(areaVetroFp([{ l: 498, h: 1708 }]).lg).toBe(4.292)
  })
})
