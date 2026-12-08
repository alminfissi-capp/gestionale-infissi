import { describe, expect, it } from 'vitest'
import { applicaComando, type Comando } from './comandi'
import { calcolaDisegno } from './geometria'
import { dividi, mettiAnta, mettiTelaio, trovaZona, zoneFinali } from './modifiche'
import type { Forma, Zona } from '@/types/rilievo-grafico'

const forma: Forma = { tipo: 'modello', modello: 'MODEL-00', misure: { L: 2000, H: 1500 } }
const vetro = (id = 'z'): Zona => ({ id, contenuto: { tipo: 'riempimento', materiale: 'vetro' } })
const applica = (radice: Zona, c: Comando, b: { tipo: 'zona' | 'pezzo'; id: string }) =>
  applicaComando(radice, calcolaDisegno({ forma, radice }), c, b)

describe('applicaComando su una zona', () => {
  it('montante: zona divisa a meta\'', () => {
    const r = applica(vetro(), { tipo: 'montante' }, { tipo: 'zona', id: 'z' })
    expect(r.radice?.contenuto).toMatchObject({ tipo: 'divisione', verso: 'montante', posizione: { modo: 'uguali' } })
    expect(zoneFinali(r.radice!)).toHaveLength(2)
  })
  it('griglia 3x2 con montanti passanti', () => {
    const r = applica(vetro(), { tipo: 'griglia', colonne: 3, righe: 2, passanti: 'montante' }, { tipo: 'zona', id: 'z' })
    expect(zoneFinali(r.radice!)).toHaveLength(6)
  })
  it('anta scorrevole a 2 ante, telaio, riempimento', () => {
    const a = applica(vetro(), { tipo: 'anta', apertura: 'scorrevole', numero: 2, mano: null }, { tipo: 'zona', id: 'z' })
    expect(a.radice?.contenuto).toMatchObject({ tipo: 'anta', apertura: 'scorrevole' })
    const t = applica(vetro(), { tipo: 'telaio' }, { tipo: 'zona', id: 'z' })
    expect(t.radice?.contenuto.tipo).toBe('telaio')
    const p = applica(vetro(), { tipo: 'riempi', materiale: 'pannello' }, { tipo: 'zona', id: 'z' })
    expect(p.radice?.contenuto).toEqual({ tipo: 'riempimento', materiale: 'pannello' })
  })
  it('cancella su una zona: diventa vuota', () => {
    expect(applica(vetro(), { tipo: 'cancella' }, { tipo: 'zona', id: 'z' }).radice?.contenuto).toEqual({ tipo: 'vuoto' })
  })
  it('il fermavetro vale come la sua zona', () => {
    const radice = vetro()
    const fermo = calcolaDisegno({ forma, radice }).pezzi.find(p => p.ruolo === 'fermavetro')!
    expect(applica(radice, { tipo: 'traverso' }, { tipo: 'pezzo', id: fermo.id }).radice?.contenuto).toMatchObject({ tipo: 'divisione', verso: 'traverso' })
  })
})

describe('applicaComando su un pezzo', () => {
  it('cancella un montante di tre: restano due parti', () => {
    const radice = dividi(vetro(), 'z', 'montante', { modo: 'uguali' }, 3)
    const m = calcolaDisegno({ forma, radice }).pezzi.filter(p => p.ruolo === 'montante')
    const r = applica(radice, { tipo: 'cancella' }, { tipo: 'pezzo', id: m[0].id })
    expect(zoneFinali(r.radice!)).toHaveLength(2)
  })
  it('cancella l\'ultimo montante: zona intera', () => {
    const radice = dividi(vetro(), 'z', 'montante', { modo: 'uguali' }, 2)
    const m = calcolaDisegno({ forma, radice }).pezzi.find(p => p.ruolo === 'montante')!
    expect(applica(radice, { tipo: 'cancella' }, { tipo: 'pezzo', id: m.id }).radice?.contenuto.tipo).toBe('riempimento')
  })
  it('cancella un\'anta e un telaio interno', () => {
    const conAnta = mettiAnta(vetro(), 'z', 'battente', 1, 'sx')
    const pa = calcolaDisegno({ forma, radice: conAnta }).pezzi.find(p => p.ruolo === 'anta')!
    expect(applica(conAnta, { tipo: 'cancella' }, { tipo: 'pezzo', id: pa.id }).radice?.contenuto.tipo).toBe('riempimento')
    const conTelaio = mettiTelaio(vetro(), 'z')
    const pt = calcolaDisegno({ forma, radice: conTelaio }).pezzi.find(p => p.ruolo === 'telaio' && p.elemento !== 'telaio')!
    expect(applica(conTelaio, { tipo: 'cancella' }, { tipo: 'pezzo', id: pt.id }).radice).toEqual(vetro())
  })
  it('telaio esterno: non si cancella e niente cambia', () => {
    const r = applica(vetro(), { tipo: 'cancella' }, { tipo: 'pezzo', id: 'T0' })
    expect(r.radice).toBeNull()
    expect(r.avviso).toMatch(/telaio esterno/i)
  })
  it('anta su un pezzo d\'anta: la aggiorna; telaio su un pezzo d\'anta: telaio intorno', () => {
    const radice = mettiAnta(vetro(), 'z', 'battente', 1, 'sx')
    const pa = calcolaDisegno({ forma, radice }).pezzi.find(p => p.ruolo === 'anta')!
    const a = applica(radice, { tipo: 'anta', apertura: 'scorrevole', numero: 3, mano: null }, { tipo: 'pezzo', id: pa.id })
    expect(a.radice?.contenuto).toMatchObject({ tipo: 'anta', apertura: 'scorrevole' })
    if (a.radice?.contenuto.tipo === 'anta') expect(a.radice.contenuto.ante).toHaveLength(3)
    const t = applica(radice, { tipo: 'telaio' }, { tipo: 'pezzo', id: pa.id })
    expect(t.radice?.contenuto.tipo).toBe('telaio')
    expect(trovaZona(t.radice!, 'z')?.contenuto.tipo).toBe('anta')
  })
  it('montante su un pezzo di telaio: niente, con avviso', () => {
    const r = applica(vetro(), { tipo: 'montante' }, { tipo: 'pezzo', id: 'T0' })
    expect(r.radice).toBeNull()
    expect(r.avviso).toBeTruthy()
  })
})
