/**
 * Pagine aperte da fornitori e clienti tramite link, senza account.
 * Non installano il service worker e non mostrano il banner "Nuova versione":
 * l'HTML non e' mai in cache, quindi ogni apertura e' gia' l'ultima versione.
 */
const PREFISSI_ESTERNI = ['/o/', '/p/', '/conferma/']

export function isPaginaEsterna(pathname: string): boolean {
  return PREFISSI_ESTERNI.some((p) => pathname.startsWith(p))
}
