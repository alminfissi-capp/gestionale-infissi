/**
 * Elenchi lunghi del catalogo FP e del rilievo: si mostrano a pagine, mai tagliati.
 * L'utente non ricorda a memoria le descrizioni del catalogo, quindi deve poter
 * arrivare a ogni voce anche senza cercarla.
 */
export const PER_PAGINA = 60

/** Numero di pagine (almeno 1, anche con zero voci). */
export function numeroPagine(totale: number, perPagina = PER_PAGINA): number {
  return Math.max(1, Math.ceil(totale / perPagina))
}

/** Riporta la pagina dentro l'intervallo valido: un filtro che accorcia l'elenco non lascia su una pagina vuota. */
export function paginaValida(pagina: number, totale: number, perPagina = PER_PAGINA): number {
  if (!Number.isFinite(pagina)) return 1
  return Math.min(Math.max(1, Math.floor(pagina)), numeroPagine(totale, perPagina))
}

/** Intervallo [da, a] (estremi inclusi) per `.range()` di PostgREST. */
export function intervalloPagina(pagina: number, perPagina = PER_PAGINA): [number, number] {
  const p = Math.max(1, Math.floor(pagina))
  return [(p - 1) * perPagina, p * perPagina - 1]
}

/** Le voci di una pagina di un elenco gia' in memoria. */
export function pagina<T>(voci: readonly T[], numero: number, perPagina = PER_PAGINA): { righe: T[]; pagina: number; pagine: number } {
  const p = paginaValida(numero, voci.length, perPagina)
  const [da] = intervalloPagina(p, perPagina)
  return { righe: voci.slice(da, da + perPagina), pagina: p, pagine: numeroPagine(voci.length, perPagina) }
}
