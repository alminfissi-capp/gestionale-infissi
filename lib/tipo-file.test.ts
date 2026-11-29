import { describe, expect, it } from 'vitest'
import { isPdf, siApreNelBrowser } from './tipo-file'
import { TIPI_CERTIFICATI_LAVORAZIONE, TIPI_DOCUMENTO_PRODUZIONE_VALUES } from '@/types/produzione'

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

describe('tipi certificati e file di lavorazione', () => {
  it('sono documenti di produzione, quindi fuori dal contabile', () => {
    expect(TIPI_CERTIFICATI_LAVORAZIONE).toEqual(['certificato', 'file_lavorazione'])
    for (const t of TIPI_CERTIFICATI_LAVORAZIONE) expect(TIPI_DOCUMENTO_PRODUZIONE_VALUES).toContain(t)
  })
})
