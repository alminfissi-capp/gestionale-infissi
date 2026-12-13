import { describe, expect, it } from 'vitest'
import { InoxEngine as E } from '@/lib/inox/motore'
import { distintaProgetto, nomeFileDistinta, progettoPerDocumenti } from '@/lib/inox/documenti'

describe('distinta di taglio del progetto', () => {
  const v = (posizione: string, quantita: number) => ({ posizione, quantita, progetto: E.defaultProject() })

  it('un solo BOM in testa, una intestazione per vetrina, le righe del motore sotto', () => {
    const csv = distintaProgetto([v('Ingresso', 1), v('', 2)])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.split('﻿').length).toBe(2)
    const righe = csv.slice(1).split('\n')
    expect(righe[0]).toBe('Vetrina 1 – Ingresso – q.tà 1')
    expect(righe[1].startsWith('Pos;Elemento;Parte')).toBe(true)
    expect(righe).toContain('Vetrina 2 – q.tà 2')
    const corpo = E.csv.cutList(E.defaultProject()).slice(1).split('\n').slice(1)
    for (const r of corpo) expect(righe).toContain(r)
  })

  it('nome del file con il cliente', () => {
    expect(nomeFileDistinta('Mario Rossi')).toBe('Mario Rossi_distinta_inox.csv')
    expect(nomeFileDistinta('')).toBe('distinta_inox.csv')
    expect(nomeFileDistinta('A/B: C')).toBe('AB C_distinta_inox.csv')
  })

  it('nome, cliente e ditta presi dal progetto WinStudio', () => {
    const p = progettoPerDocumenti(E.defaultProject(), { nome: 'Negozio', posizione: 'Ingresso', cliente: 'Mario Rossi' })
    expect(p.name).toBe('Negozio – Ingresso')
    expect(p.cliente).toBe('Mario Rossi')
    expect(p.ditta).toBe('A.L.M. Infissi')
  })
})

describe('distinta: intestazione sicura per Excel', () => {
  it('la posizione non apre celle né formule', () => {
    const csv = distintaProgetto([{ posizione: '=SOMMA(A1);x\nb', quantita: 1, progetto: E.defaultProject() }])
    const prima = csv.slice(1).split('\n')[0]
    expect(prima).toBe('Vetrina 1 – SOMMA(A1) x b – q.tà 1')
  })
})

describe('schedaOfficina con il materiale', () => {
  it('ferro: niente «acciaio inox AISI 304» nella descrizione; inox invariata', async () => {
    const { InoxEngine: E } = await import('@/lib/inox/motore')
    const { schedaOfficina } = await import('@/lib/inox/documenti')
    const p = E.defaultProject()
    expect(schedaOfficina(p, 'inox')).toBe(E.html.sheetBody(p))
    const f = schedaOfficina(p, 'ferro')
    expect(f).not.toContain('acciaio inox')
    expect(f).toContain('Serramento in tubolare di ferro')
  })
})
