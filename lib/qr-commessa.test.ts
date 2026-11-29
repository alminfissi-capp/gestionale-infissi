import { describe, expect, it } from 'vitest'
import {
  etichettaCommessa,
  cssStampaEtichette,
  qrDocumentoCommessa,
  percorsoDopoLogin,
  posizioneQrSuPagina,
  urlQrCommessa,
} from './qr-commessa'

describe('urlQrCommessa', () => {
  it("compone l'indirizzo della pagina di Produzione", () => {
    expect(urlQrCommessa('https://gestionale-infissi.vercel.app/', 'abc')).toBe(
      'https://gestionale-infissi.vercel.app/produzione/abc'
    )
  })
})

describe('etichettaCommessa', () => {
  it('usa il numero', () => expect(etichettaCommessa(' 45-2026 ')).toBe('45-2026'))
  it('senza numero scrive Commessa', () => {
    expect(etichettaCommessa('')).toBe('Commessa')
    expect(etichettaCommessa(null)).toBe('Commessa')
    expect(etichettaCommessa(undefined)).toBe('Commessa')
  })
})

describe('percorsoDopoLogin', () => {
  it('accetta un percorso interno con query', () => {
    expect(percorsoDopoLogin('/produzione/abc?x=1')).toBe('/produzione/abc?x=1')
  })
  // Tab e a capo il browser li toglie dall'indirizzo: "/\t/evil.com" diventa "//evil.com".
  it.each([null, undefined, '', 'https://evil.it', '//evil.it', '/\\evil.it', 'produzione', '/login', '/login?da=/x',
    '/\t/evil.com', '/\n/evil.com', '/\r/evil.com', '/\t\\evil.com', '/produzione\\..\\x'])(
    'rifiuta %s',
    (v) => {
      expect(percorsoDopoLogin(v)).toBe('/')
    }
  )
})

describe('posizioneQrSuPagina', () => {
  const box = { x: 0, y: 0, width: 595, height: 842 }

  it('pagina dritta: angolo in basso a destra', () => {
    const d = posizioneQrSuPagina(box, 0, 48, 17)
    expect(d.x).toBeCloseTo(530)
    expect(d.y).toBeCloseTo(17)
    expect(d.width).toBeCloseTo(48)
    expect(d.height).toBeCloseTo(48)
    expect(d.rotate).toBe(0)
  })

  it('crop box spostato: si parte dal box', () => {
    const d = posizioneQrSuPagina({ x: 100, y: 50, width: 595, height: 842 }, 0, 48, 17)
    expect(d.x).toBeCloseTo(630)
    expect(d.y).toBeCloseTo(67)
  })

  it.each([90, 180, 270])('ruotata %i: il QR resta quadrato e dentro la pagina', (r) => {
    const d = posizioneQrSuPagina(box, r, 48, 17)
    expect(d.width).toBeCloseTo(48)
    expect(d.height).toBeCloseTo(48)
    expect(d.rotate).toBe(r)
    expect(d.x).toBeGreaterThanOrEqual(0)
    expect(d.x).toBeLessThanOrEqual(595)
    expect(d.y).toBeGreaterThanOrEqual(0)
    expect(d.y).toBeLessThanOrEqual(842)
  })
})

describe('qrDocumentoCommessa', () => {
  it('unisce indirizzo e scritta della commessa', () => {
    expect(qrDocumentoCommessa('abc', '', 'https://x.it')).toEqual({
      url: 'https://x.it/produzione/abc',
      numero: 'Commessa',
    })
  })
})

describe('cssStampaEtichette', () => {
  it("l'etichetta singola segue la carta della stampante (globals.css impone A4)", () => {
    expect(cssStampaEtichette('singola')).toMatch(/@page\s*\{[^}]*size:\s*auto/)
    expect(cssStampaEtichette('singola')).toMatch(/margin:\s*0/)
  })
  it('il foglio A4 resta A4', () => {
    expect(cssStampaEtichette('a4')).toMatch(/@page\s*\{[^}]*size:\s*A4/)
  })
  it('il testo lungo non sborda nella cella accanto (globals.css forza overflow visible)', () => {
    expect(cssStampaEtichette('a4')).toMatch(/\.etichetta-qr[^{]*\{[^}]*overflow:\s*hidden\s*!important/)
  })
})
