import { describe, expect, it } from 'vitest'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import { applicaListino, conVetriArchivio, listinoIniziale, nuovaVetrina, spessoreVetro, tipiVetro } from '@/lib/inox/listino'

describe('listino inox', () => {
  it('applicaListino cambia prezzi e vetri e lascia forma e sezioni', () => {
    const p = E.defaultProject()
    const l = listinoIniziale()
    l.prices.kg.sat = 9.9
    l.vetri['55.1'] = 70
    const q = applicaListino(p, l)
    expect(q.prices.kg.sat).toBe(9.9)
    expect(q.glass.A.p).toBe(70)
    expect(q.frame).toEqual(p.frame)
    expect(q.nodes).toEqual(p.nodes)
    expect(p.prices.kg.sat).toBe(5.8) // l'originale non cambia
  })

  it('una vetrina nuova dal listino iniziale costa come il progetto di esempio', () => {
    const v = nuovaVetrina(listinoIniziale(), 'Vetrina', 'Mario Rossi')
    expect(v.name).toBe('Vetrina')
    expect(v.cliente).toBe('Mario Rossi')
    expect(E.calc(v).mat).toBeCloseTo(1505.03, 2)
  })

  it('il listino iniziale ha un prezzo per ogni vetro del catalogo', () => {
    const l = listinoIniziale()
    for (const [nome] of E.GLASS) expect(l.vetri[nome]).toBe(48)
    expect(l.acc.length).toBeGreaterThan(0)
    expect(l.cut.bar).toBe(6000)
  })
})

describe('applicaListino: correzioni della revisione', () => {
  it('tiene i €/m forzati nella vetrina (offerte del fornitore)', () => {
    const l = listinoIniziale()
    const p = E.migrate(E.defaultProject())
    p.prices.over['40x40x2|sat'] = 9.8
    expect(applicaListino(p, l).prices.over['40x40x2|sat']).toBe(9.8)
  })
  it('un progetto vecchio o incompleto non fa errore', () => {
    const q = applicaListino({ frame: { L: 1000 } } as unknown as ProgettoInox, listinoIniziale())
    expect(q.frame.L).toBe(1000)
    expect(q.glass.A.p).toBe(48)
  })
})

describe("vetri dall'archivio", () => {
  const conArchivio = () => ({ ...listinoIniziale(), vetri: { 'Stratificato 66.2': 60 }, spessori: { 'Stratificato 66.2': 12.76 } })
  it('applicaListino con spessori imposta lo spessore del vetro scelto', () => {
    const p = E.defaultProject()
    p.glass.A.type = 'Stratificato 66.2'
    const q = applicaListino(p, conArchivio())
    expect(q.glass.A.t).toBe(12.76)
    expect(q.glass.A.p).toBe(60)
  })
  it('senza spessori (listino di prima) lo spessore resta', () => {
    const p = E.defaultProject()
    const t = p.glass.A.t
    expect(applicaListino(p, listinoIniziale()).glass.A.t).toBe(t)
  })
  it("tipi: quelli dell'archivio, più il tipo attuale se manca, più Altro", () => {
    expect(tipiVetro(conArchivio(), ['Vecchio 33.1'])).toEqual(['Stratificato 66.2', 'Vecchio 33.1', 'Altro'])
    expect(tipiVetro(conArchivio(), ['Altro', 'Stratificato 66.2'])).toEqual(['Stratificato 66.2', 'Altro'])
  })
  it('spessore: archivio, poi motore, poi nessuno', () => {
    expect(spessoreVetro(conArchivio(), 'Stratificato 66.2')).toBe(12.76)
    const [nome, t] = E.GLASS.find(g => g[1])!
    expect(spessoreVetro(listinoIniziale(), nome)).toBe(t)
    expect(spessoreVetro(listinoIniziale(), 'Inventato')).toBeNull()
  })
})

describe('vetrina nuova', () => {
  it("non porta i €/m d'esempio del motore: solo quelli del listino", () => {
    const l = listinoIniziale(); l.prices.over = { '30x30x2|grezzo': 4 }
    expect(nuovaVetrina(l, 'x', 'y').prices.over).toEqual({ '30x30x2|grezzo': 4 })
  })
})

describe('aggiornare i prezzi non cambia gli accessori scelti', () => {
  const l = () => ({ ...listinoIniziale(), acc: [
    { c: 'ACP 5007', d: 'Cerniera', q: 2, m: 'a' as const, p: 15 },
    { c: '', d: 'Maniglione', q: 1, m: 'p' as const, p: 40 },
    { c: 'X1', d: 'Senza prezzo', q: 1, m: 'v' as const, p: 0 },
  ] })
  it('tiene la lista e le quantità della vetrina, aggiorna solo i prezzi trovati per codice o descrizione', () => {
    const p = E.defaultProject()
    p.acc = [
      { c: 'ACP 5007', d: 'Cerniera vecchia', q: 3, m: 'a', p: 10 },
      { c: '', d: 'Maniglione', q: 2, m: 'p', p: 30 },
      { c: 'X1', d: 'Senza prezzo', q: 1, m: 'v', p: 7 },
      { c: '', d: 'Scritto a mano', q: 1, m: 'v', p: 5 },
    ]
    const q = applicaListino(p, l())
    expect(q.acc.map(a => [a.d, a.q, a.p])).toEqual([['Cerniera vecchia', 3, 15], ['Maniglione', 2, 40], ['Senza prezzo', 1, 7], ['Scritto a mano', 1, 5]])
  })
  it('una vetrina nuova parte dagli accessori del listino', () => {
    expect(nuovaVetrina(l(), 'x', 'y').acc.map(a => a.d)).toEqual(['Cerniera', 'Maniglione', 'Senza prezzo'])
  })
  it('un vetro senza prezzo non porta a zero quello della vetrina, ma resta tra i tipi', () => {
    const lv = { ...listinoIniziale(), vetri: { Prezzato: 50 }, spessori: { Prezzato: 10, Nuovo: 8 } }
    const p = E.defaultProject()
    p.glass.A.type = 'Nuovo'; p.glass.A.p = 33
    expect(applicaListino(p, lv).glass.A.p).toBe(33)
    expect(tipiVetro(lv, [])).toEqual(['Prezzato', 'Nuovo', 'Altro'])
  })
})

describe('conVetriArchivio', () => {
  it("aggiunge i vetri dell'archivio che il progetto non ha; quelli del progetto tengono prezzo e spessore", () => {
    const progetto = { ...listinoIniziale(), vetri: { '55.1': 50, Altro: 0 }, spessori: { '55.1': 11 } }
    const archivio = { ...listinoIniziale(), vetri: { '55.1': 70, 'Selettivo + Argon': 120 }, spessori: { '55.1': 11.5, 'Selettivo + Argon': 28, 'Senza prezzo': 6 } }
    const l = conVetriArchivio(progetto, archivio)
    expect(l.vetri).toEqual({ '55.1': 50, Altro: 0, 'Selettivo + Argon': 120 })
    expect(l.spessori).toEqual({ '55.1': 11, 'Selettivo + Argon': 28, 'Senza prezzo': 6 })
    expect(tipiVetro(l, [])).toEqual(['55.1', 'Selettivo + Argon', 'Senza prezzo', 'Altro'])
    expect(progetto.vetri).toEqual({ '55.1': 50, Altro: 0 })
  })
  it('senza archivio resta il listino del progetto', () => {
    const progetto = listinoIniziale()
    expect(conVetriArchivio(progetto, null)).toBe(progetto)
  })
})

describe('nuovaVetrina di ferro', () => {
  it('tutti i tubi della vetrina d’esempio diventano neri', () => {
    const p = nuovaVetrina(listinoIniziale(), 'V', 'C', 'ferro')
    expect(Object.values(p.nodes).every(n => n.items.every(i => i.fin === 'nero'))).toBe(true)
    expect(Object.values(nuovaVetrina(listinoIniziale(), 'V', 'C').nodes).some(n => n.items.some(i => i.fin === 'grezzo'))).toBe(true)
  })
})
