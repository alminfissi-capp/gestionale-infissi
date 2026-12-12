import { describe, expect, it } from 'vitest'
import { aggiornaInParallelo } from '@/lib/inox/coda-prezzi'

const attesa = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('aggiornaInParallelo', () => {
  it('al massimo n insieme, tutti fatti, errori contati', async () => {
    let attivi = 0, picco = 0
    const visti: string[] = []
    const esito = await aggiornaInParallelo(['a', 'b', 'c', 'd', 'e'], 3, async id => {
      attivi++; picco = Math.max(picco, attivi)
      await attesa(5)
      attivi--
      visti.push(id)
      return id !== 'c'
    }, () => false)
    expect(picco).toBe(3)
    expect(visti.sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(esito).toEqual({ fatti: 5, errori: 1, fermato: false })
  })
  it('un errore lanciato conta come errore e non ferma gli altri', async () => {
    const esito = await aggiornaInParallelo(['a', 'b'], 3, async id => { if (id === 'a') throw new Error('x'); return true }, () => false)
    expect(esito).toEqual({ fatti: 2, errori: 1, fermato: false })
  })
  it('fermato: non ne parte nessun altro', async () => {
    let stop = false
    const partiti: string[] = []
    const esito = await aggiornaInParallelo(['a', 'b', 'c', 'd'], 1, async id => { partiti.push(id); if (id === 'b') stop = true; return true }, () => stop)
    expect(partiti).toEqual(['a', 'b'])
    expect(esito.fermato).toBe(true)
  })
})
