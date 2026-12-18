import { describe, expect, it } from 'vitest'
import { commessaFp } from '../__fixtures__/commesse'
import { LARGHEZZE_PREDEFINITE, larghezzeAnte, larghezzeDaPoligoni, pezziECampi, versoDivisione } from './geometria'
import type { NodoStruttura } from '../strutture-xml'
import { codiceDaDxf } from './voce'

const somma = (pezzi: { dxf: string; lunghezza: number }[], parte: string) =>
  pezzi.filter(p => p.dxf.includes(parte)).reduce((s, p) => s + p.lunghezza, 0)

describe('170-26G scorrevole 2 ante 1900 x 2350', () => {
  const { struttura } = commessaFp('170-26G')
  const { pezzi, campi } = pezziECampi(struttura.albero, { L: 1900, H: 2350, L0: 1900, H0: 2350, quote: {} }, { ...LARGHEZZE_PREDEFINITE, telaio: 46.7 })

  it('telaio: 2 lati da 2350 e 2 da 1900', () => {
    expect(pezzi.filter(p => p.tipo === 8050).map(p => p.lunghezza).sort((a, b) => a - b)).toEqual([1900, 1900, 2350, 2350])
  })
  it('ante: 8 pezzi, somma entro il 5% di FP PRO (12,88 m)', () => {
    expect(pezzi.filter(p => p.tipo === 8100)).toHaveLength(8)
    expect(Math.abs(somma(pezzi, 'TT8011') - 12880) / 12880).toBeLessThan(0.05)
  })
  it('ante scorrevoli sovrapposte al centro: traversi delle ante di circa 946 come in FP PRO', () => {
    const traversi = pezzi.filter(p => p.tipo === 8100 && p.lunghezza < 1500)
    expect(traversi).toHaveLength(4)
    for (const p of traversi) expect(Math.abs(p.lunghezza - 946)).toBeLessThan(10)
  })
  it('ante scorrevoli dentro le guide: montanti delle ante di circa 2274 come in FP PRO', () => {
    const montanti = pezzi.filter(p => p.tipo === 8100 && p.lunghezza > 1500)
    expect(montanti).toHaveLength(4)
    for (const p of montanti) expect(Math.abs(p.lunghezza - 2274)).toBeLessThan(5)
  })
  it('2 vetri vicini a 814 x 2142 (entro 5 cm)', () => {
    expect(campi).toHaveLength(2)
    for (const c of campi) {
      expect(Math.abs(c.l - 814)).toBeLessThan(50)
      expect(Math.abs(c.h - 2142)).toBeLessThan(50)
    }
  })
})

describe('172-26G porta 2 ante 1200 x 2200 con zoccoli, fasce e pannelli', () => {
  const { struttura } = commessaFp('172-26G')
  const { pezzi, campi } = pezziECampi(struttura.albero, { L: 1200, H: 2200, L0: 1200, H0: 2200, quote: {} }, { ...LARGHEZZE_PREDEFINITE, telaio: 28, anta: 51.5 })

  it('telaio a 3 lati (sopra la soglia)', () => {
    expect(pezzi.filter(p => p.tipo === 8050)).toHaveLength(3)
  })
  it('2 vetri e 2 pannelli', () => {
    expect(campi.filter(c => c.tipo === 'vetro')).toHaveLength(2)
    expect(campi.filter(c => c.tipo === 'pannello')).toHaveLength(2)
  })
  it('anta principale da 850 (SashDim): vetro e pannello larghi circa 733 come in FP PRO', () => {
    const larghi = campi.filter(c => c.l > 400)
    expect(larghi).toHaveLength(2)
    for (const c of larghi) expect(Math.abs(c.l - 733)).toBeLessThan(60)
  })
  it('la fascia divide il vetro sopra (1084) dal pannello sotto (726)', () => {
    const vetro = campi.find(c => c.tipo === 'vetro' && c.l > 400)!
    const pannello = campi.find(c => c.tipo === 'pannello' && c.l > 400)!
    expect(Math.abs(vetro.h - 1084) / 1084).toBeLessThan(0.1)
    expect(Math.abs(pannello.h - 726) / 726).toBeLessThan(0.15)
  })
})

describe('misure diverse dalla nominale', () => {
  it('il telaio segue le misure del rilievo', () => {
    const { struttura } = commessaFp('170-26G')
    const { pezzi } = pezziECampi(struttura.albero, { L: 2400, H: 2200, L0: 1900, H0: 2350, quote: {} }, LARGHEZZE_PREDEFINITE)
    expect(pezzi.filter(p => p.tipo === 8050).map(p => p.lunghezza).sort((a, b) => a - b)).toEqual([2200, 2200, 2400, 2400])
  })
})

describe('casi limite', () => {
  const nodo = (n: Partial<NodoStruttura>): NodoStruttura => ({
    tipo: 0, codice: 1, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi: [], accessori: [], kit: [], figli: [], ...n,
  })
  it('nodo sconosciuto con un pezzo: lungo quanto la zona', () => {
    const albero = [nodo({ tipo: 9999, pezzi: [{ tipo: 9999, dxf: 'X\\P1.DXF', serie: 'X', indice: 0 }] })]
    expect(pezziECampi(albero, { L: 1000, H: 800, L0: 1000, H0: 800, quote: {} }, LARGHEZZE_PREDEFINITE).pezzi)
      .toEqual([{ dxf: 'X\\P1.DXF', tipo: 9999, lunghezza: 1000 }])
  })
  it('misure troppo piccole: nessun pezzo negativo', () => {
    const albero = [nodo({ tipo: 8600, pezzi: [1, 2, 3, 4].map(() => ({ tipo: 8050, dxf: 'X\\T.DXF', serie: 'X', indice: 0 })),
      figli: [nodo({ tipo: 8610, codice: 2, pezzi: [{ tipo: 8090, dxf: 'X\\A.DXF', serie: 'X', indice: 0 }] })] })]
    const r = pezziECampi(albero, { L: 60, H: 60, L0: 1000, H0: 1000, quote: {} }, LARGHEZZE_PREDEFINITE)
    expect(r.pezzi.every(p => p.lunghezza > 0)).toBe(true)
  })
})

describe('binari e bilico come FP PRO (105-2024)', () => {
  const nodo = (n: Partial<NodoStruttura>): NodoStruttura => ({
    tipo: 0, codice: 1, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi: [], accessori: [], kit: [], figli: [], ...n,
  })
  const telaio = (figli: NodoStruttura[]) => nodo({ tipo: 8600, pezzi: ['TS', 'TA', 'TD', 'TB'].map(c => ({ tipo: 8050, dxf: `X\\${c}.DXF`, serie: 'X', indice: 0 })), figli })
  const vetro = (codice: number) => nodo({ tipo: 8650, codice, pezzi: [{ tipo: 8510, dxf: 'GLASSES\\V.DXF', serie: '', indice: 0 }] })
  const misure = { L: 2000, H: 1500, L0: 2000, H0: 1500, quote: {} }
  it('scorrevole 2 ante: l anta di sinistra sul binario 3, quella di destra sull 1 (voci 10 e 11)', () => {
    const ante = nodo({ tipo: 8620, codice: 2, elementi: 2, pezzi: [0, 1].flatMap(i => [1, 2, 3, 4].map(() => ({ tipo: 8100, dxf: 'X\\A.DXF', serie: 'X', indice: i }))), figli: [vetro(3), vetro(4)] })
    const { bordi } = pezziECampi([telaio([ante])], misure, LARGHEZZE_PREDEFINITE)
    expect(bordi.find(b => b.codici[0] === 'TS')?.binario).toBe(3)
    expect(bordi.find(b => b.codici[0] === 'TD')?.binario).toBe(1)
  })
  it('bilico: riporto 8250 a sinistra, 8240 a destra, fra telaio e anta; nessun profilo fuori posto', () => {
    const anta = nodo({ tipo: 8610, codice: 3, pezzi: [1, 2, 3, 4].map(() => ({ tipo: 8090, dxf: 'X\\A.DXF', serie: 'X', indice: 0 })), figli: [vetro(4)] })
    const bilico = nodo({ tipo: 8230, codice: 2, pezzi: [
      ...[1, 2, 3].map(() => ({ tipo: 8250, dxf: 'X\\RA.DXF', serie: 'X', indice: 0 })),
      ...[1, 2, 3].map(() => ({ tipo: 8240, dxf: 'X\\RB.DXF', serie: 'X', indice: 0 })),
    ], figli: [anta] })
    const r = pezziECampi([telaio([bilico])], misure, LARGHEZZE_PREDEFINITE)
    expect(r.bordiNonCollocati).toEqual([])
    expect(r.bordi.find(b => b.codici[0] === 'TS')?.codici).toEqual(['TS', 'RA', 'A'])
    expect(r.bordi.find(b => b.codici[0] === 'TD')?.codici).toEqual(['TD', 'RB', 'A'])
  })
})

describe('larghezzeDaPoligoni', () => {
  it('spessore del telaio dal pezzo verticale sul bordo sinistro', () => {
    expect(larghezzeDaPoligoni([[0, 0, 46.7, 0, 46.7, 2350, 0, 2350]]).telaio).toBe(46.7)
  })
  it('senza poligoni: valori predefiniti', () => {
    expect(larghezzeDaPoligoni([])).toEqual(LARGHEZZE_PREDEFINITE)
  })
})

describe('larghezzeAnte', () => {
  it('anta fissa da 850, l\'altra prende il resto', () => {
    expect(larghezzeAnte(1144, 2, [{ SashDim: '850.000000' }, { SashDim: '0.000000' }])).toEqual([850, 294])
  })
  it('senza misure: parti uguali', () => expect(larghezzeAnte(1800, 2, [])).toEqual([900, 900]))
  it('fisse piu\' larghe della zona: parti uguali', () => {
    expect(larghezzeAnte(800, 2, [{ SashDim: '850' }, { SashDim: '0' }])).toEqual([400, 400])
  })
})

describe('misure vere dei profili dai DXF (sezioni)', () => {
  const conSezioni = (nome: string) => {
    const { dati, struttura } = commessaFp(nome)
    const sez = new Map(dati.anagrafica.sezioni.map(s => [s.codice, s]))
    const sezione = (dxf: string) => sez.get(codiceDaDxf(dxf)) ?? null
    return pezziECampi(struttura.albero, { L: dati.l, H: dati.h, L0: dati.l, H0: dati.h, quote: {} }, LARGHEZZE_PREDEFINITE, sezione)
  }
  it('170-26G: telaio allungato dell\'aletta (2394 e 1944 come la lista di taglio di FP PRO)', () => {
    const { pezzi } = conSezioni('170-26G')
    expect(pezzi.filter(p => p.tipo === 8050).map(p => p.lunghezza).sort((a, b) => a - b)).toEqual([1944, 1944, 2394, 2394])
  })
  it('170-26G: ante e vetri dalla vista vera del telaio (46,7)', () => {
    const { pezzi, campi } = conSezioni('170-26G')
    for (const p of pezzi.filter(p => p.tipo === 8100 && p.lunghezza > 1500)) expect(Math.abs(p.lunghezza - 2274)).toBeLessThan(5)
    for (const c of campi) expect(Math.abs(c.h - 2142) / 2142).toBeLessThan(0.05)
  })
  it('172-26G: vetro e pannello dell\'anta principale entro il 10% di FP PRO', () => {
    const { campi } = conSezioni('172-26G')
    const vetro = campi.find(c => c.tipo === 'vetro' && c.l > 400)!
    const pannello = campi.find(c => c.tipo === 'pannello' && c.l > 400)!
    expect(Math.abs(vetro.l - 733) / 733).toBeLessThan(0.1)
    expect(Math.abs(vetro.h - 1084) / 1084).toBeLessThan(0.1)
    expect(Math.abs(pannello.h - 726) / 726).toBeLessThan(0.1)
  })
  it('170-26G: il vetro entra nella cava dell\'anta (814 x 2142 come FP PRO, non la luce 790 x 2118)', () => {
    const { campi } = conSezioni('170-26G')
    for (const c of campi) {
      expect(Math.abs(c.l - 814)).toBeLessThan(3)
      expect(Math.abs(c.h - 2142)).toBeLessThan(3)
    }
  })
  it('172-26G: vetro dell\'anta principale largo come FP PRO (733)', () => {
    const vetro = conSezioni('172-26G').campi.find(c => c.tipo === 'vetro' && c.l > 400)!
    expect(Math.abs(vetro.l - 733)).toBeLessThan(3)
  })
})

describe('monoblocco ES40 (117-26G voce 8, 2320 x 3080): cassonetto e telaio a giunti dritti', () => {
  const nodo = (n: Partial<NodoStruttura>): NodoStruttura => ({
    tipo: 0, codice: 1, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi: [], accessori: [], kit: [], figli: [], ...n,
  })
  const g = (tipo: number, profili: [string, string]) => ({ chiave: `${tipo}${profili.join()}`, angolo: 90, filtri: [], tipo, profili })
  // Montanti ES4053A dritti contro il cassonetto in alto e liberi in basso; traversi ES4311 dritti fra i montanti.
  const montante = { tipo: 8050, dxf: 'ED_ES40\\ES4053A.DXF', serie: 'ED_ES40', indice: 0, giunti: { sx: g(2, ['AS4865A', 'ES4053A']), dx: null } }
  const traverso = { tipo: 8050, dxf: 'ED_ES40\\ES4311.DXF', serie: 'ED_ES40', indice: 0, giunti: { sx: g(2, ['ES4053A', 'ES4311']), dx: g(2, ['ES4053A', 'ES4311']) } }
  const albero = [nodo({
    tipo: 8290, pezzi: [{ tipo: 8290, dxf: 'ED_ES40\\AS4865A.DXF', serie: 'ED_ES40', indice: 0 }],
    figli: [nodo({ tipo: 8600, codice: 2, pezzi: [montante, traverso, montante, traverso] })],
  })]
  const sezioni: Record<string, { vista: number; aletta: number }> = {
    'ED_ES40\\AS4865A.DXF': { vista: 318.6, aletta: 12.2 }, 'ED_ES40\\ES4053A.DXF': { vista: 70.5, aletta: 21 }, 'ED_ES40\\ES4311.DXF': { vista: 41.6, aletta: 0 },
  }
  const r = pezziECampi(albero, { L: 2320, H: 3080, L0: 2320, H0: 3080, quote: {} }, LARGHEZZE_PREDEFINITE, d => sezioni[d] ?? null)
  const lung = (codice: string) => r.pezzi.filter(p => codiceDaDxf(p.dxf) === codice).map(p => Math.round(p.lunghezza))
  it('cassonetto lungo quanto la larghezza', () => expect(lung('AS4865A')).toEqual([2320]))
  it('montanti sotto il cassonetto, senza aletta: 3080 - 319 = 2761 come FP PRO', () => expect(lung('ES4053A')).toEqual([2761, 2761]))
  it('traversi fra i montanti: 2320 - 2 x 70,5 = 2179 come FP PRO', () => expect(lung('ES4311')).toEqual([2179, 2179]))
  it('telaio a 45 (senza giunti dritti): aletta su entrambe le estremita\', come prima', () => {
    const a45 = [nodo({ tipo: 8600, pezzi: [1, 2, 3, 4].map(() => ({ tipo: 8050, dxf: 'ED_ES40\\ES4053A.DXF', serie: 'ED_ES40', indice: 0 })) })]
    const p = pezziECampi(a45, { L: 1000, H: 1200, L0: 1000, H0: 1200, quote: {} }, LARGHEZZE_PREDEFINITE, d => sezioni[d] ?? null).pezzi
    expect(p.map(x => x.lunghezza)).toEqual([1242, 1042, 1242, 1042])
  })
})

describe('nodo riempimento con fermavetri e vetro insieme (TOPSLIDE)', () => {
  const nodo = (n: Partial<NodoStruttura>): NodoStruttura => ({
    tipo: 0, codice: 1, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi: [], accessori: [], kit: [], figli: [], ...n,
  })
  const fv = { tipo: 8180, dxf: 'X\\FV.DXF', serie: 'X', indice: 0 }
  const albero = [nodo({ tipo: 8650, pezzi: [fv, fv, fv, fv, { tipo: 8510, dxf: 'GLASSES\\V.DXF', serie: 'GLASSES', indice: 0 }] })]
  const r = pezziECampi(albero, { L: 2040, H: 2185, L0: 2040, H0: 2185, quote: {} }, LARGHEZZE_PREDEFINITE)
  it('il vetro sta dentro i fermavetri: zona - 2 x (20 - 12,5)', () => {
    expect([r.campi[0].l, r.campi[0].h]).toEqual([2025, 2170])
  })
  it('fermavetri: due alti quanto la zona e due larghi', () => {
    expect(r.pezzi.map(p => p.lunghezza)).toEqual([2185, 2040, 2185, 2040])
  })
})

describe('porta scorrevole monovia (SL 106 UP, 02-PORTA SCORR 2A MONOV, 2180 x 2650)', () => {
  const nodo = (n: Partial<NodoStruttura>): NodoStruttura => ({
    tipo: 0, codice: 0, elementi: 1, x: null, y: null, prm: [], macro: null, ante: [], ird: [], pezzi: [], accessori: [], kit: [], figli: [], ...n,
  })
  const pezzo = (tipo: number, dxf: string, indice = 0) => ({ tipo, dxf, serie: 'AL_SLIDE', indice })
  const anta = Array.from({ length: 8 }, (_, i) => pezzo(8100, 'AL_SLIDE/TT1611.DXF', i < 4 ? 0 : 1))
  // Come FP PRO: coprivite e guida in alto, soglia (telaio di un lato) in basso, telaio in alto,
  // poi due divisioni senza profilo (8010) a 545 e 1635 con un jolly a ogni lato e le ante al centro.
  const albero = [nodo({
    tipo: 8190, codice: 1, lati: [false, true, false, false], pezzi: [pezzo(8190, 'AL_SLIDE/SL20820.DXF')],
    figli: [nodo({
      tipo: 8600, codice: 15, lati: [false, false, false, true], pezzi: [pezzo(8050, 'AL_SLIDE/SL20807A.DXF')],
      figli: [nodo({
        tipo: 8280, codice: 16, lati: [false, true, false, false], pezzi: [pezzo(8280, 'AL_SLIDE/SL20817.DXF')],
        figli: [nodo({
          tipo: 8600, codice: 17, lati: [false, true, false, false], pezzi: [pezzo(8050, 'AL_SLIDE/TT8025A.DXF')],
          figli: [nodo({
            tipo: 8010, codice: 18, x: 545, y: 2378, pezzi: [pezzo(8010, '')],
            figli: [
              nodo({ tipo: 8782, codice: 19, x: 312, y: 2305, lati: [false, false, true, false], pezzi: [pezzo(8782, 'AL_SLIDE/SL20814B.DXF')] }),
              nodo({
                tipo: 8010, codice: 20, x: 1635, y: 2469, pezzi: [pezzo(8010, '')],
                figli: [
                  nodo({
                    tipo: 8620, codice: 21, x: 877, y: 1364, elementi: 2, macro: { SliderNumBinary: '1' }, pezzi: anta,
                    figli: [nodo({ tipo: 8510, codice: 23, pezzi: [pezzo(8510, 'GLASSES/V.DXF')] }), nodo({ tipo: 8510, codice: 24, pezzi: [pezzo(8510, 'GLASSES/V.DXF')] })],
                  }),
                  nodo({ tipo: 8782, codice: 22, x: 1787, y: 2045, lati: [true, false, false, false], pezzi: [pezzo(8782, 'AL_SLIDE/SL20814B.DXF')] }),
                ],
              }),
            ],
          })],
        })],
      })],
    })],
  })]
  const viste: Record<string, number> = { SL20820: 47.8, SL20807A: 11.9, SL20817: 52.6, TT8025A: 46.69, SL20814B: 12, TT1611: 78 }
  const r = pezziECampi(albero, { L: 2180, H: 2650, L0: 2180, H0: 2650, quote: {} }, LARGHEZZE_PREDEFINITE,
    dxf => (viste[codiceDaDxf(dxf)] !== undefined ? { vista: viste[codiceDaDxf(dxf)], aletta: 0 } as never : null))

  it('telai e guide di un lato solo: orizzontali, lunghi quanto la porta (prima finivano a sinistra, 2650)', () => {
    expect(r.pezzi.filter(p => [8190, 8280, 8050].includes(p.tipo)).map(p => p.lunghezza)).toEqual([2180, 2180, 2180, 2180])
  })
  it('le divisioni 8010 chiudono le ante fra 545 e 1635, senza sormonto su un binario', () => {
    expect(r.ante.map(a => [a.zona.x0, a.zona.x1])).toEqual([[545, 1090], [1090, 1635]])
  })
  it('jolly verticali, alti quanto la zona; vetri dentro le ante (prima 972 x 2536)', () => {
    for (const p of r.pezzi.filter(p => p.tipo === 8782)) expect(p.lunghezza).toBeGreaterThan(2400)
    expect(r.campi).toHaveLength(2)
    for (const c of r.campi) expect(c.l).toBeLessThan(450)
  })
})

describe('versoDivisione', () => {
  const n = (x: number | null, y: number | null, figli: [number | null, number | null][]) =>
    ({ x, y, figli: figli.map(([fx, fy]) => ({ x: fx, y: fy }) as NodoStruttura) })
  it('verticale se i figli stanno a destra e a sinistra della x', () => {
    expect(versoDivisione(n(545, 2378, [[312, 2305], [1635, 2469]]))).toBe('v')
  })
  it('orizzontale se stanno sopra e sotto della y', () => {
    expect(versoDivisione(n(null, 1000, [[null, 500], [null, 1500]]))).toBe('h')
  })
  it('null se non si capisce', () => {
    expect(versoDivisione(n(500, 500, [[600, 600]]))).toBeNull()
  })
})
