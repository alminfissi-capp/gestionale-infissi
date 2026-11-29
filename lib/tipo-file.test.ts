import { describe, expect, it } from 'vitest'
import { isPdf, siApreNelBrowser } from './tipo-file'

describe('isPdf', () => {
  it("riconosce l'estensione, maiuscola o no", () => expect(isPdf('Disegno.PDF')).toBe(true))
  it('un DXF non e un PDF', () => expect(isPdf('x.dxf')).toBe(false))
  it('senza estensione decide il tipo dichiarato', () => {
    expect(isPdf('senza-estensione', 'application/pdf')).toBe(true)
    expect(isPdf('senza-estensione', null)).toBe(false)
  })
})

describe('siApreNelBrowser', () => {
  it('i file di lavorazione si scaricano', () => {
    expect(siApreNelBrowser('pezzo.dxf')).toBe(false)
    expect(siApreNelBrowser('telaio.step')).toBe(false)
  })
  it('PDF e immagini si aprono', () => {
    expect(siApreNelBrowser('foto.jpg')).toBe(true)
    expect(siApreNelBrowser('cert.pdf')).toBe(true)
  })
})
