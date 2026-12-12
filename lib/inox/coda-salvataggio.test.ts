import { describe, expect, it } from 'vitest'
import { creaCodaSalvataggio } from '@/lib/inox/coda-salvataggio'

describe('coda del salvataggio automatico', () => {
  it('uscendo prima degli 800 ms la modifica in attesa si salva lo stesso, una volta sola', async () => {
    const salvati: string[] = []
    const coda = creaCodaSalvataggio<string>(async d => { salvati.push(d); return true })
    coda.metti('minuti 120')
    await coda.svuota() // uscita dall'editor
    await coda.svuota() // il timer che scatta dopo non risalva
    expect(salvati).toEqual(['minuti 120'])
  })
  it('vince l\'ultima modifica', async () => {
    const salvati: string[] = []
    const coda = creaCodaSalvataggio<string>(async d => { salvati.push(d); return true })
    coda.metti('a'); coda.metti('b')
    expect(coda.inAttesa()).toBe(true)
    await coda.svuota()
    expect(salvati).toEqual(['b'])
    expect(coda.inAttesa()).toBe(false)
  })
  it('niente in attesa: svuota non salva e risponde ok', async () => {
    let chiamate = 0
    const coda = creaCodaSalvataggio<string>(async () => { chiamate++; return true })
    expect(await coda.svuota()).toBe(true)
    expect(chiamate).toBe(0)
  })
})
