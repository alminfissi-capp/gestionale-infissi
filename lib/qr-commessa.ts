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
  if (da.startsWith('//') || da.startsWith('/\\')) return '/'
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
