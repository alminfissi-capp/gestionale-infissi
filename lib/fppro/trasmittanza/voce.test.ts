import { describe, expect, it } from 'vitest'
import type { AreeVoce } from './aree'
import type { RigaIncrocio } from './incroci'
import type { RigaPsi } from './formula'
import { calcolaTrasmittanzaVoce, riepilogoRilievo, ufDaBordi, type EsitoVoceTrasmittanza, type VoceRilievoT } from './voce'

const aree: AreeVoce = {
  ag: 1.5, ap: 0, af: 0.5, lg: 5, lp: 0, vetri: 1, pannelli: 0, avvisi: [],
  bordi: [
    { codici: ['T1', 'A1'], lunghezza: 1000, larghezza: 100, binario: 0, lati: [], area: 0.1 },
    { codici: ['A1', 'R1', 'A1'], lunghezza: 1000, larghezza: 300, binario: 0, lati: [], area: 0.3 },
  ],
}
const incroci: RigaIncrocio[] = [
  { fp_id: 1, uf: 1.6, profili: [{ serie: 'S', codice: 'T1' }, { serie: 'S', codice: 'A1' }], binario: 0 },
  { fp_id: 2, uf: 2.0, profili: [{ serie: 'S', codice: 'A1' }, { serie: 'S', codice: 'R1' }, { serie: 'S', codice: 'A1' }], binario: 0 },
  { fp_id: 3, uf: 2.5, profili: [{ serie: 'S', codice: null }], binario: 0 },
]
const psi: RigaPsi[] = [{ materiale: 2, basso_emissivo: true, canalina_calda: false, psi: 0.11 }]
const base = { aree, serieDi: () => 'S', materiale: 2, parametri: { ug: 1.1, bassoEmissivo: true, canalinaCalda: false }, incroci, psi }

describe('calcolaTrasmittanzaVoce', () => {
  it('Uf medio pesato sulle aree delle sezioni: 1,9', () => {
    const r = calcolaTrasmittanzaVoce(base)
    if (!r.ok) throw new Error(r.motivi.join())
    expect(r.grandezze.uf).toBeCloseTo(1.9, 6)
    expect(r.grandezze.psiG).toBe(0.11)
    // (1,5·1,1 + 0,5·1,9 + 5·0,11) / 2 = 1,575 → 1,58
    expect(r.uw).toBe(1.58)
    expect(r.incroci).toHaveLength(2)
  })
  it('senza Ug: motivo', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, parametri: null })
    expect(!r.ok && r.motivi.join()).toContain('Ug mancante')
  })
  it('Psi non trovato: motivo', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, parametri: { ug: 1.1, bassoEmissivo: false, canalinaCalda: true } })
    expect(!r.ok && r.motivi.join()).toContain('Psi')
  })
  it('incrocio di serie: calcola con avviso', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, aree: { ...aree, bordi: [{ codici: ['T1', 'X9'], lunghezza: 1000, larghezza: 100, binario: 0, lati: [], area: 0.1 }] } })
    if (!r.ok) throw new Error(r.motivi.join())
    expect(r.grandezze.uf).toBe(2.5)
    expect(r.avvisi.join()).toContain('di serie')
    expect(r.incroci[0].origine).toBe('serie')
  })
  it('aree bloccate e Ug mancante: tutti e due i motivi', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, aree: { bloccato: ['Manca la sezione DXF di X1'] }, parametri: null })
    expect(!r.ok && r.motivi).toEqual(expect.arrayContaining(['Manca la sezione DXF di X1', expect.stringContaining('Ug mancante')]))
  })
  it('materiale non impostato: motivo', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, materiale: 0 })
    expect(!r.ok && r.motivi.join()).toContain('Materiale')
  })
  it('pannelli: non ancora gestiti', () => {
    const r = calcolaTrasmittanzaVoce({ ...base, aree: { ...aree, ap: 0.2, pannelli: 1 } })
    expect(!r.ok && r.motivi.join()).toContain('pannelli')
  })
})

describe('riepilogoRilievo', () => {
  const voci: VoceRilievoT[] = [
    { id: 'a', numero: 1, descrizione: 'Finestra', quantita: 3, fp: true },
    { id: 'b', numero: 2, descrizione: 'Porta', quantita: 1, fp: true },
    { id: 'c', numero: 3, descrizione: 'Vetrina disegnata', quantita: 1, fp: false },
  ]
  const ok = calcolaTrasmittanzaVoce(base)
  const esiti = new Map<string, EsitoVoceTrasmittanza>([['a', ok], ['b', { ok: false, motivi: ['Ug mancante'] }]])
  it('tre gruppi, la quantita non cambia l Uw', () => {
    const r = riepilogoRilievo(voci, esiti)
    expect(r.calcolate.map(v => v.id)).toEqual(['a'])
    expect(r.calcolate[0].quantita).toBe(3)
    expect(r.calcolate[0].esito.uw).toBe(1.58)
    expect(r.bloccate.map(v => [v.id, v.motivi])).toEqual([['b', ['Ug mancante']]])
    expect(r.nonComprese.map(v => v.id)).toEqual(['c'])
  })
  it('voce FP senza esito: bloccata', () => {
    const r = riepilogoRilievo([{ id: 'z', numero: 9, descrizione: '', quantita: 1, fp: true }], new Map())
    expect(r.bloccate).toHaveLength(1)
  })
})

describe('ufDaBordi', () => {
  it('media pesata sulla parte dell Af di ogni sezione, senza Ug ne Psi', () => {
    const r = ufDaBordi(aree.bordi, () => 'S', incroci)
    expect(r.motivi).toEqual([])
    expect(r.uf).toBeCloseTo(1.9, 6)
    expect(r.incroci.map(i => i.uf)).toEqual([1.6, 2.0])
  })
  it('posizioni non verificabili (scorrevole, bilico): con Uf diversi bloccata, con Uf uguali calcolata', () => {
    expect(ufDaBordi(aree.bordi, () => 'S', incroci, 'Scorrevole: X').motivi).toEqual(['Scorrevole: X'])
    const uguali = ufDaBordi([aree.bordi[0], { ...aree.bordi[0], area: 0.5 }], () => 'S', incroci, 'Scorrevole: X')
    expect(uguali.motivi).toEqual([])
    expect(uguali.uf).toBeCloseTo(1.6, 9)
  })
  it('incrocio mancante: motivo, Uf null', () => {
    const r = ufDaBordi([{ codici: ['Z1', 'Z2'], binario: 0, area: 0.001 }], () => 'ALTRA', incroci)
    expect(r.uf).toBeNull()
    expect(r.motivi.join()).toContain('Z1')
  })
})
