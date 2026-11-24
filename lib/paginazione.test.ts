import { describe, expect, it } from 'vitest'
import { intervalloPagina, numeroPagine, pagina, paginaValida, PER_PAGINA } from './paginazione'

describe('paginazione', () => {
  it('60 per pagina di default', () => {
    expect(PER_PAGINA).toBe(60)
  })

  it('conta le pagine, almeno una', () => {
    expect(numeroPagine(0)).toBe(1)
    expect(numeroPagine(60)).toBe(1)
    expect(numeroPagine(61)).toBe(2)
    expect(numeroPagine(701)).toBe(12)
    expect(numeroPagine(101, 50)).toBe(3)
  })

  it('riporta la pagina dentro i limiti', () => {
    expect(paginaValida(0, 200)).toBe(1)
    expect(paginaValida(-3, 200)).toBe(1)
    expect(paginaValida(9, 200)).toBe(4)
    expect(paginaValida(2.7, 200)).toBe(2)
    expect(paginaValida(Number.NaN, 200)).toBe(1)
    expect(paginaValida(5, 0)).toBe(1)
  })

  it('intervallo per PostgREST con estremi inclusi', () => {
    expect(intervalloPagina(1)).toEqual([0, 59])
    expect(intervalloPagina(3)).toEqual([120, 179])
    expect(intervalloPagina(2, 50)).toEqual([50, 99])
  })

  it('nessuna voce resta fuori: le pagine insieme le contengono tutte, una volta sola', () => {
    const voci = Array.from({ length: 137 }, (_, i) => i)
    const { pagine } = pagina(voci, 1)
    const viste = Array.from({ length: pagine }, (_, i) => pagina(voci, i + 1).righe).flat()
    expect(viste).toEqual(voci)
  })

  it('una pagina oltre la fine mostra l\'ultima, non una vuota', () => {
    const voci = Array.from({ length: 70 }, (_, i) => i)
    const r = pagina(voci, 5)
    expect(r.pagina).toBe(2)
    expect(r.righe).toEqual(voci.slice(60))
  })
})
