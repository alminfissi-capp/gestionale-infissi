import { describe, expect, it } from 'vitest'
import { calcolaDisegno } from './geometria'
import { dividi, eliminaElemento, mettiAnta, mettiTelaio, togliTelaio, trovaZona, zonaDiElemento, zoneFinali } from './modifiche'
import { ingombro } from './forma'
import type { Forma, Zona } from '@/types/rilievo-grafico'

const rett = (L: number, H: number): Forma => ({ tipo: 'modello', modello: 'MODEL-00', misure: { L, H } })
const vetro = (id = 'z0'): Zona => ({ id, contenuto: { tipo: 'riempimento', materiale: 'vetro' } })

/** Veranda 3000x2000 con un montante a meta': due campi a vetro, a e b */
const veranda = (): Zona => {
  const r = dividi(vetro('r'), 'r', 'montante', { modo: 'uguali' }, 2)
  const c = r.contenuto
  if (c.tipo !== 'divisione') throw new Error('attesa divisione')
  return { ...r, contenuto: { ...c, parti: [vetro('a'), vetro('b')] } }
}

describe('mettiTelaio / togliTelaio', () => {
  it('il contenuto della zona passa dentro il telaio, con lo stesso id', () => {
    const r = mettiTelaio(veranda(), 'b')
    const dentro = trovaZona(r, 'b')
    expect(dentro?.contenuto).toEqual({ tipo: 'riempimento', materiale: 'vetro' })
    const div = r.contenuto
    if (div.tipo !== 'divisione') throw new Error()
    const campo = div.parti[1]
    expect(campo.id).not.toBe('b')
    expect(campo.contenuto.tipo).toBe('telaio')
    if (campo.contenuto.tipo !== 'telaio') throw new Error()
    expect(campo.contenuto.interno.id).toBe('b')
    expect(zoneFinali(r)).toEqual(['a', 'b'])
  })
  it('anche su una zona con ante: le ante restano dentro', () => {
    const conAnte = mettiAnta(veranda(), 'b', 'scorrevole', 2, null)
    const r = mettiTelaio(conAnte, 'b')
    const dentro = trovaZona(r, 'b')
    expect(dentro?.contenuto.tipo).toBe('anta')
  })
  it('togliere il telaio riporta il campo com\'era', () => {
    const prima = mettiAnta(veranda(), 'b', 'scorrevole', 2, null)
    const r = mettiTelaio(prima, 'b')
    const campo = r.contenuto.tipo === 'divisione' ? r.contenuto.parti[1] : null
    if (!campo || campo.contenuto.tipo !== 'telaio') throw new Error()
    expect(zonaDiElemento(r, campo.contenuto.id)?.id).toBe(campo.id)
    expect(togliTelaio(r, campo.contenuto.id)).toEqual(prima)
    expect(eliminaElemento(r, campo.contenuto.id)).toEqual(prima)
  })
  it('zona che non esiste: niente cambia', () => {
    const v = veranda()
    expect(mettiTelaio(v, 'nessuna')).toEqual(v)
    expect(togliTelaio(v, 'nessuno')).toEqual(v)
  })
})

describe('calcolo del telaio interno', () => {
  const radice = mettiAnta(mettiTelaio(veranda(), 'b'), 'b', 'scorrevole', 2, null)
  const telaioId = (() => {
    const c = radice.contenuto
    if (c.tipo !== 'divisione' || c.parti[1].contenuto.tipo !== 'telaio') throw new Error()
    return c.parti[1].contenuto.id
  })()

  it('4 lati con ruolo telaio, nominati Telaio 2, nel campo di destra', () => {
    const c = calcolaDisegno({ forma: rett(3000, 2000), radice })
    const interni = c.pezzi.filter(p => p.elemento === telaioId)
    expect(interni).toHaveLength(4)
    expect(interni.every(p => p.ruolo === 'telaio')).toBe(true)
    expect(interni.map(p => p.nome).sort()).toEqual(['Telaio 2 destro', 'Telaio 2 inferiore', 'Telaio 2 sinistro', 'Telaio 2 superiore'])
    expect(interni.every(p => p.tratti.flat().every(q => q.x >= 1500 - 1))).toBe(true)
    // telaio esterno invariato: 4 pezzi T0..T3
    expect(c.pezzi.filter(p => p.elemento === 'telaio').map(p => p.id).sort()).toEqual(['T0', 'T1', 'T2', 'T3'])
  })
  it('le ante stanno dentro il telaio interno (poligono piu\' piccolo del campo)', () => {
    const c = calcolaDisegno({ forma: rett(3000, 2000), radice })
    const campo = c.zone.find(z => z.id !== 'b' && c.pezzi.some(p => p.elemento === telaioId) && !z.foglia && ingombro(z.poligono.p).minX > 1000)
    expect(campo).toBeTruthy()
    const ante = c.ante.filter(a => a.apertura === 'scorrevole')
    expect(ante).toHaveLength(2)
    // le ante scorrono dentro: i loro bordi hanno coperture maggiori del campo senza telaio
    const senza = calcolaDisegno({ forma: rett(3000, 2000), radice: mettiAnta(veranda(), 'b', 'scorrevole', 2, null) })
    const pezzoAnta = (cc: typeof c) => cc.pezzi.filter(p => p.ruolo === 'anta_scorrevole').map(p => p.larghezzaTratto).sort((x, y) => y - x)[0]
    expect(pezzoAnta(c)).toBeGreaterThan(pezzoAnta(senza))
  })
  it('id dei pezzi stabili cambiando le misure', () => {
    const a = calcolaDisegno({ forma: rett(3000, 2000), radice }).pezzi.filter(p => p.elemento === telaioId).map(p => p.id).sort()
    const b = calcolaDisegno({ forma: rett(3600, 2400), radice }).pezzi.filter(p => p.elemento === telaioId).map(p => p.id).sort()
    expect(b).toEqual(a)
  })
  it('due telai interni: Telaio 2 e Telaio 3', () => {
    const due = mettiTelaio(mettiTelaio(veranda(), 'a'), 'b')
    const nomi = calcolaDisegno({ forma: rett(3000, 2000), radice: due }).pezzi.filter(p => p.ruolo === 'telaio' && p.elemento !== 'telaio').map(p => p.nome.split(' ').slice(0, 2).join(' '))
    expect([...new Set(nomi)].sort()).toEqual(['Telaio 2', 'Telaio 3'])
  })
})
