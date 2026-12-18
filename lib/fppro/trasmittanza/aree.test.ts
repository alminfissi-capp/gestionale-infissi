import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { XMLParser } from 'fast-xml-parser'
import { OPZIONI_XML, strutturaDaXml } from '../strutture-xml'
import { commessaFp } from '../__fixtures__/commesse'
import { LARGHEZZE_PREDEFINITE, pezziECampi } from '../calcolo/geometria'
import { accostamentiDaCampione, applicaAccostamenti, firmaProfili } from '../calcolo/accostamenti'
import { codiceDaDxf } from '../calcolo/voce'
import { areeVoce, misureVetroFp, profiliCheTengonoIlVetro, INCASSO_VETRO_FP, type AreeVoce, type CercaNod } from './aree'

const ekos = strutturaDaXml(new XMLParser(OPZIONI_XML).parse(
  new TextDecoder('windows-1252').decode(readFileSync(join(__dirname, '..', '__fixtures__', 'ekos-2-ante.str.xml'))),
))
const vista50 = () => ({ vista: 50, aletta: 0 })
// SLIDE80 (170-26G): anta TT8011 col suo vetro = -12 in GLASSES.NOD.
const nodSlide80: CercaNod = p => (p.endsWith('TT8011.DXF') ? { valore: -12 } : null)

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
  it('170-26G senza posizioni delle ante nel JOB: calcolata, ma vale solo con Uf tutti uguali', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, sezione, nodSlide80)
    if ('bloccato' in r) throw new Error(r.bloccato.join())
    expect(r.soloUfUniforme).toContain('Scorrevole')
  })
  it('170-26G con le ante accostate: Ag + Af = L x H, binari diversi, bordo centrale binario 0', () => {
    const { dati, input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione, nodSlide80) as AreeVoce
    expect('bloccato' in r).toBe(false)
    expect(r.ag + r.ap + r.af).toBeCloseTo(dati.l * dati.h / 1e6, 6)
    expect(r.vetri).toBe(2)
    const binari = new Set(r.bordi.filter(b => b.codici[0].startsWith('TT8002')).map(b => b.binario))
    expect(binari).toEqual(new Set([1, 3]))
    expect(r.bordi.filter(b => b.codici.filter(c => c === 'TT8011').length === 2).map(b => b.binario)).toEqual([0])
  })
  it('172-26G porta con pannelli: bloccata finche\' l area del pannello di FP non e\' verificata', () => {
    const { input, sezione } = conSezioni('172-26G')
    const r = areeVoce(input, sezione, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('pannell')
  })
  it('Ag e Lg dalla luce del NOD (vetro - 2 x 12 per SLIDE80), Af = L x H - Ag', () => {
    const { dati, input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione, nodSlide80) as AreeVoce
    const albero = applicaAccostamenti(input.albero, nodi)
    const { campi } = pezziECampi(albero, input, LARGHEZZE_PREDEFINITE, d => sezione(codiceDaDxf(d)))
    expect(r.ag).toBeCloseTo(campi.reduce((t, c) => t + (c.l - 24) * (c.h - 24), 0) / 1e6, 6)
    expect(r.lg).toBeCloseTo(campi.reduce((t, c) => t + 2 * (c.l - 24 + c.h - 24), 0) / 1e3, 6)
    expect(r.af).toBeCloseTo(dati.l * dati.h / 1e6 - r.ag, 6)
  })
  it('coppia assente nei NOD: bloccata, mai stimata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione, () => null)
    expect('bloccato' in r && r.bloccato.join()).toContain('assente nei NOD')
  })
  it('coppia con valori diversi nei NOD: bloccata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const nodi = { '10': { ante: { sx: 0, dx: 0, basso: 0, alto: 0, fuga: -90 } } }
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione, () => ({ ambiguo: [-12, -10] }))
    expect('bloccato' in r && r.bloccato.join()).toContain('valori diversi')
  })
  it('profilo che tiene il vetro: l anta dello scorrevole', () => {
    const { input } = conSezioni('170-26G')
    const vetro = input.albero.flatMap(function giu(n): typeof input.albero { return [n, ...n.figli.flatMap(giu)] }).find(n => n.pezzi.some(p => p.tipo === 8510))!
    expect(profiliCheTengonoIlVetro(input.albero, String(vetro.codice))?.map(d => codiceDaDxf(d))).toEqual(['TT8011'])
  })
  it('sezione mancante: bloccata col codice', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce(input, c => (c === 'TT8011' ? null : sezione(c)), nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('TT8011')
  })
  it('struttura con ante mai calcolata in FP: bloccata', () => {
    const r = areeVoce({ albero: ekos.albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [] }, vista50, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('mai calcolata')
  })
})

describe('areeVoce: mai geometria stimata', () => {
  it('anta battente senza accostamento nella variante: bloccata', () => {
    const r = areeVoce({ albero: ekos.albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [{ profili: firmaProfili(ekos.albero), nodi: {} }] }, vista50, () => ({ valore: -15 }))
    expect('bloccato' in r && r.bloccato.join()).toContain('accostament')
  })
  it('vetri dello scorrevole senza misure di FP (niente accostamento del vetro): bloccata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const nodi = Object.fromEntries(Object.entries(input.accostamenti[0].nodi).filter(([, a]) => !a.riempimento))
    const r = areeVoce({ ...input, accostamenti: [{ profili: input.accostamenti[0].profili, nodi }] }, sezione, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('Vetri dello scorrevole')
  })
  it('variante di accostamenti di un altra combinazione di profili: bloccata', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce({ ...input, accostamenti: [{ ...input.accostamenti[0], profili: 'ALTRO,PROFILO' }] }, sezione, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('Combinazione di profili mai calcolata')
  })
  it('combinazione mai calcolata con le coppie: il motivo dice quale coppia manca (scorrevole non componibile)', () => {
    const { input, sezione } = conSezioni('170-26G')
    const r = areeVoce({ ...input, accostamenti: [], coppie: { dizionario: {}, nodProfili: () => null } }, sezione, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('Scorrevole: le ante scorrevoli non si compongono')
  })
  it('battente mai calcolato con le coppie dai NOD: composto, con l\'avviso', () => {
    // Ekos: ogni profilo accostato a 12 nei NOD, fuga e luce delle ante dal dizionario.
    const diz: Record<string, Record<string, number>> = {}
    const r0 = areeVoce({ albero: ekos.albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [], coppie: { dizionario: diz, nodProfili: () => ({ valore: 12 }) } }, vista50, () => ({ valore: -15 }))
    // Senza fuga e luce nel dizionario resta bloccata, ma per quelle e non per gli accostamenti ai telai.
    expect('bloccato' in r0 && r0.bloccato.join()).toMatch(/Fuga fra le ante|Luce dell'anta/)
    expect('bloccato' in r0 && r0.bloccato.join()).not.toContain('mai accostati')
  })
  it('anta senza profili propri: bloccata', () => {
    const albero = structuredClone(ekos.albero)
    const anta = albero[0].figli[0]
    anta.pezzi = anta.pezzi.filter(p => p.indice !== 1 || p.tipo === 8150)
    const r = areeVoce({ albero, L: 1200, H: 1400, L0: 1200, H0: 1400, quote: {}, accostamenti: [] }, vista50, nodSlide80)
    expect('bloccato' in r && r.bloccato.join()).toContain('Anta 2')
  })
})

// Calcoli salvati in FP PRO con Psi 0,06 (105-2024): luce = vetro + 2 x valore NOD.
describe('misureVetroFp: luce, Ag e Lg come i calcoli salvati in FP PRO', () => {
  const m2 = (x: { ag: number; lg: number }[]) => ({ ag: +(x.reduce((t, v) => t + v.ag, 0) / 1e6).toFixed(6), lg: +(x.reduce((t, v) => t + v.lg, 0) / 1e3).toFixed(6) })
  it('incasso del vetro sopra il profilo: 15 mm', () => expect(INCASSO_VETRO_FP).toBe(15))
  it('voce 1 PLANET CVI (+8,5): 2 vetri 517,45 x 2748 -> Ag 2,649778, Lg 13,1978', () => {
    const v = misureVetroFp({ l: 517.45, h: 2748 }, 8.5, 8.5)
    expect(m2([v, v])).toEqual({ ag: 2.649778, lg: 13.1978 })
  })
  it('voce 3 CVI 1 anta: 498 x 1708 -> Ag 0,785304, Lg 4,48', () => {
    expect(m2([misureVetroFp({ l: 498, h: 1708 }, 8.5, 8.5)])).toEqual({ ag: 0.785304, lg: 4.48 })
  })
  it('voce 4 fermavetro PL1418 (-15): 1407 x 2786 + 1281 x 2660 -> Ag 7,085142, Lg 16,028', () => {
    expect(m2([misureVetroFp({ l: 1407, h: 2786 }, -15, -15), misureVetroFp({ l: 1281, h: 2660 }, -15, -15)])).toEqual({ ag: 7.085142, lg: 16.028 })
  })
  it('voce 9 SLIDE80 (-12): 1453,55 x 1592 + 1453,55 x 1591,8 -> Ag 4,482783, Lg 11,9898', () => {
    expect(m2([misureVetroFp({ l: 1453.55, h: 1592 }, -12, -12), misureVetroFp({ l: 1453.55, h: 1591.8 }, -12, -12)])).toEqual({ ag: 4.482783, lg: 11.9898 })
  })
  it('vetro scelto piu\' spesso (CVI +8,5 -> +11,5): la luce resta, il vetro si accorcia di 6 mm', () => {
    const v = misureVetroFp({ l: 498, h: 1708 }, 8.5, 11.5)
    expect(v.lg).toBe(2 * (515 + 1725))
    expect(v.ag).toBeCloseTo((492 - 30) * (1702 - 30), 6)
  })
})
