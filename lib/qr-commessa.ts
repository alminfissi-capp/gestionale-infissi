import { posizioneSuPdf, type BoxPdf, type DisegnoFirma } from './conferme-ordine'

/** Lato del QR timbrato sui PDF: 48 pt, circa 17 mm, si legge dal telefono anche su A4. */
export const LATO_QR_PT = 48
/** Distanza del QR dai bordi della pagina: 17 pt, circa 6 mm. */
export const MARGINE_QR_PT = 17

/** Indirizzo dentro il QR: la commessa in Produzione, protetta da login e permesso. */
export function urlQrCommessa(origin: string, commessaId: string): string {
  return `${origin.replace(/\/+$/, '')}/produzione/${commessaId}`
}

/** Testo accanto al QR. Una commessa senza numero non resta con una scritta vuota. */
export function etichettaCommessa(numero: string | null | undefined): string {
  return numero?.trim() || 'Commessa'
}

/**
 * Dove tornare dopo il login. Solo percorsi del gestionale: `//sito` e `/\sito`
 * i browser li leggono come un altro dominio, e `/login` farebbe un giro a vuoto.
 */
export function percorsoDopoLogin(da: string | null | undefined): string {
  if (!da || !da.startsWith('/')) return '/'
  // Caratteri di controllo e barre rovesciate: il browser toglie tab e a capo
  // dall'indirizzo e tratta "\" come "/", quindi "/\t/sito" diventerebbe "//sito".
  if (/[\x00-\x1F\x7F\\]/.test(da)) return '/'
  if (da.startsWith('//')) return '/'
  if (da === '/login' || da.startsWith('/login?') || da.startsWith('/login/')) return '/'
  return da
}

/**
 * Il QR in basso a destra della pagina come la si vede a video, anche se il PDF
 * ha il crop box spostato o la pagina ruotata (i disegni scansionati spesso lo
 * sono): stesso calcolo del timbro sulle conferme d'ordine.
 */
export function posizioneQrSuPagina(
  box: BoxPdf,
  rotazione: number,
  latoPt: number,
  marginePt: number
): DisegnoFirma {
  const r = (((Math.round(rotazione / 90) * 90) % 360) + 360) % 360
  const larghezzaVista = r === 90 || r === 270 ? box.height : box.width
  const altezzaVista = r === 90 || r === 270 ? box.width : box.height
  return posizioneSuPdf(
    {
      x: (larghezzaVista - marginePt - latoPt) / larghezzaVista,
      y: (altezzaVista - marginePt - latoPt) / altezzaVista,
      larghezza: latoPt / larghezzaVista,
      altezza: latoPt / altezzaVista,
    },
    box,
    rotazione
  )
}

/**
 * QR da timbrare sui PDF di una commessa. L'indirizzo di produzione ha la
 * precedenza, cosi' il QR e' lo stesso dell'etichetta stampata.
 */
export function qrDocumentoCommessa(
  commessaId: string,
  numero: string | null | undefined,
  origin: string = process.env.NEXT_PUBLIC_APP_URL ||
    (typeof window !== 'undefined' ? window.location.origin : '')
): { url: string; numero: string } {
  return { url: urlQrCommessa(origin, commessaId), numero: etichettaCommessa(numero) }
}

/**
 * Regole di stampa della pagina etichette. globals.css impone `size: A4` e
 * `overflow: visible !important` a tutta la stampa: senza `size: auto`
 * l'etichetta singola uscirebbe in A4 anche su una stampante di etichette, e
 * senza l'overflow nascosto un nome lungo finirebbe nell'etichetta accanto.
 */
export function cssStampaEtichette(modo: 'singola' | 'a4'): string {
  const pagina = modo === 'singola' ? '@page { size: auto; margin: 0 }' : '@page { size: A4; margin: 8mm }'
  return `${pagina}\n@media print { .etichetta-qr, .etichetta-qr * { overflow: hidden !important } }`
}
