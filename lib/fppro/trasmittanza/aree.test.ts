import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { XMLParser } from 'fast-xml-parser'
import { OPZIONI_XML, strutturaDaXml } from '../strutture-xml'
import { commessaFp } from '../__fixtures__/commesse'
import { LARGHEZZE_PREDEFINITE, pezziECampi } from '../calcolo/geometria'
import { accostamentiDaCampione, firmaProfili } from '../calcolo/accostamenti'
import { codiceDaDxf } from '../calcolo/voce'
import { areeVoce, type AreeVoce } from './aree'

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
  it('170-26G scorrevole: Ag + Af = L x H, 2 vetri, perimetro dei vetri', () => {
    const { dati, input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, sezione) as AreeVoce
    expect('bloccato' in r).toBe(false)
    expect(r.ag + r.ap + r.af).toBeCloseTo(dati.l * dati.h / 1e6, 6)
    expect(r.vetri).toBe(2)
    expect(r.ag).toBeGreaterThan(2.5)
    expect(r.lg).toBeGreaterThan(10)
  })
  it('170-26G: ante scorrevoli su binari diversi, bordo centrale binario 0', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, sezione) as AreeVoce
    const binari = new Set(r.bordi.filter(b => b.codici[0].startsWith('TT8002')).map(b => b.binario))
    expect(binari).toEqual(new Set([1, 3]))
    expect(r.bordi.filter(b => b.codici.filter(c => c === 'TT8011').length === 2).map(b => b.binario)).toEqual([0])
  })
  it('172-26G porta: vetri e pannelli separati, Ag + Ap + Af = L x H', () => {
    const { dati, input, sezione } = conSezioni('172-26G')
    const r = areeVoce(input, sezione) as AreeVoce
    expect('bloccato' in r).toBe(false)
    expect(r.vetri).toBe(2)
    expect(r.pannelli).toBe(2)
    expect(r.ap).toBeGreaterThan(0)
    expect(r.ag + r.ap + r.af).toBeCloseTo(dati.l * dati.h / 1e6, 6)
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
