import { describe, expect, it } from 'vitest'
import {
  filtriInUrl, immagineAllegato, percorsoDellOrg, leggiFiltri, nomeFileEstratto, selezionaRighe, testoFattura, totaliEstratto,
  type FiltriEstratto, type RigaEstratto,
} from '@/lib/estratto-scadenze'

const riga = (o: Partial<RigaEstratto>): RigaEstratto => ({
  id: 'x', data: '2026-03-15', fornitore: 'Rossi', descrizione: '', rata: null, categoria: 'assegno', conto: null,
  importo: 100, stato: 'da_pagare', fatture: [], allegato: null, ...o,
})
const tutti: FiltriEstratto = {
  dal: '2026-01-01', al: '2026-12-31', categorie: ['finanziamento', 'assegno', 'utenza', 'tassa', 'altro'],
  stato: 'tutte', annullate: false, daProgrammare: false,
}

describe('leggiFiltri', () => {
  it('ripiego: anno di oggi, tutte le tipologie, tutte', () => {
    expect(leggiFiltri({}, '2026-07-10')).toEqual(tutti)
  })
  it('valori sbagliati scartati, date scambiate se al prima di dal', () => {
    const f = leggiFiltri({ dal: '2026-12-31', al: '2026-01-01', cat: 'pippo,assegno', stato: 'boh', annullate: '1' }, '2026-07-10')
    expect(f).toMatchObject({ dal: '2026-01-01', al: '2026-12-31', categorie: ['assegno'], stato: 'tutte', annullate: true })
    expect(leggiFiltri({ dal: '2026-02-30x', cat: 'pippo' }, '2026-07-10')).toMatchObject({ dal: '2026-01-01', categorie: tutti.categorie })
  })
  it('andata e ritorno dall\'URL', () => {
    const f: FiltriEstratto = { ...tutti, categorie: ['finanziamento', 'assegno'], stato: 'pagate', daProgrammare: true }
    expect(leggiFiltri(Object.fromEntries(new URLSearchParams(filtriInUrl(f))), '2020-01-01')).toEqual(f)
  })
})

describe('selezionaRighe', () => {
  const righe = [
    riga({ id: 'b', data: '2026-03-15', fornitore: 'Bianchi' }),
    riga({ id: 'a', data: '2026-03-15', fornitore: 'Alfa', categoria: 'finanziamento', stato: 'pagata' }),
    riga({ id: 'f', data: '2025-12-31' }),
    riga({ id: 'n', stato: 'annullata' }),
    riga({ id: 'p', data: null }),
    riga({ id: 'u', categoria: 'utenza' }),
  ]
  it('periodo, annullate e da programmare esclusi; ordine per data poi fornitore', () => {
    expect(selezionaRighe(righe, tutti).map(r => r.id)).toEqual(['a', 'b', 'u'])
  })
  it('tipologie e stato', () => {
    expect(selezionaRighe(righe, { ...tutti, categorie: ['finanziamento', 'utenza'] }).map(r => r.id)).toEqual(['a', 'u'])
    expect(selezionaRighe(righe, { ...tutti, stato: 'pagate' }).map(r => r.id)).toEqual(['a'])
    expect(selezionaRighe(righe, { ...tutti, stato: 'da_pagare' }).map(r => r.id)).toEqual(['b', 'u'])
  })
  it('annullate e da programmare se richieste; senza data in fondo', () => {
    expect(selezionaRighe(righe, { ...tutti, annullate: true, daProgrammare: true }).map(r => r.id)).toEqual(['a', 'b', 'n', 'u', 'p'])
  })
})

describe('totaliEstratto', () => {
  it('annullate fuori; pagato e da pagare per tipologia', () => {
    const t = totaliEstratto([
      riga({ importo: 100, stato: 'pagata' }), riga({ importo: 50 }), riga({ importo: 999, stato: 'annullata' }),
      riga({ importo: 30, categoria: 'tassa' }),
    ])
    expect(t).toMatchObject({ pagato: 100, daPagare: 80, totale: 180 })
    expect(t.perCategoria).toEqual([
      { categoria: 'assegno', pagato: 100, daPagare: 50, totale: 150, n: 2 },
      { categoria: 'tassa', pagato: 0, daPagare: 30, totale: 30, n: 1 },
    ])
  })
})

describe('testoFattura', () => {
  it('fattura, nota di credito, fattura sparita', () => {
    expect(testoFattura({ tipo: 'fattura', numero: '45', data: '2026-02-02', quota: 1200, stato: 'pagata' })).toBe('Fatt. 45 del 02/02/2026 · 1.200,00 € · pagata')
    expect(testoFattura({ tipo: 'nota_credito', numero: null, data: '2026-02-02', quota: -50, stato: 'da_pagare' })).toBe('N.C. s.n. del 02/02/2026 · -50,00 € · da pagare')
    expect(testoFattura({ tipo: 'fattura', numero: '7', data: '2026-01-05', quota: 10, stato: null })).toBe('Fatt. 7 del 05/01/2026 · 10,00 € · non trovata su FiC')
  })
})

it('nomeFileEstratto', () => {
  expect(nomeFileEstratto(tutti)).toBe('Estratto scadenze dal 01.01.26 al 31.12.26')
})

it("immagineAllegato: anteprima del PDF, foto se immagine, niente se PDF senza anteprima", () => {
  expect(immagineAllegato('a/f.pdf', 'a/f.jpg')).toBe('a/f.jpg')
  expect(immagineAllegato('a/f.png', null)).toBe('a/f.png')
  expect(immagineAllegato('a/f.PDF', null)).toBeNull()
  expect(immagineAllegato(null, null)).toBeNull()
})

it('fattura sparita senza data: niente «del undefined»', () => {
  expect(testoFattura({ tipo: 'fattura', numero: null, data: '', quota: 120, stato: null })).toBe('Fatt. s.n. · 120,00 € · non trovata su FiC')
})

it("una sola data valida: l'altra prende l'anno di quella", () => {
  expect(leggiFiltri({ dal: 'xx', al: '2025-03-01' }, '2026-07-10')).toMatchObject({ dal: '2025-01-01', al: '2025-03-01' })
  expect(leggiFiltri({ dal: '2024-05-01', al: 'yy' }, '2026-07-10')).toMatchObject({ dal: '2024-05-01', al: '2024-12-31' })
})

it("percorsoDellOrg: solo file della propria organizzazione, niente risalite", () => {
  const org = '00000000-0000-0000-0000-000000000001'
  expect(percorsoDellOrg(`${org}/scadenze/x/1.jpg`, org)).toBe(true)
  expect(percorsoDellOrg(`99999999-0000-0000-0000-000000000001/scadenze/x/1.jpg`, org)).toBe(false)
  expect(percorsoDellOrg(`${org}/../altra/1.jpg`, org)).toBe(false)
  expect(percorsoDellOrg('', org)).toBe(false)
})
