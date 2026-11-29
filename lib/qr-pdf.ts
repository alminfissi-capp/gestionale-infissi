import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import QRCode from 'qrcode'
import { posizioneSuPdf, type BoxPdf } from './conferme-ordine'
import { LATO_QR_PT, MARGINE_QR_PT, posizioneQrSuPagina } from './qr-commessa'

export type QrDocumento = { url: string; numero: string }

const ALTEZZA_SCRITTA_PT = 8
const CORPO_SCRITTA_PT = 6

/** Rettangolo a video (in punti dall'angolo in alto a sinistra) portato nello spazio della pagina. */
function rettangoloVisto(box: BoxPdf, rotazione: number, x: number, y: number, l: number, h: number) {
  const r = (((Math.round(rotazione / 90) * 90) % 360) + 360) % 360
  const lv = r === 90 || r === 270 ? box.height : box.width
  const hv = r === 90 || r === 270 ? box.width : box.height
  return posizioneSuPdf({ x: x / lv, y: y / hv, larghezza: l / lv, altezza: h / hv }, box, rotazione)
}

/** Sposta un punto lungo gli assi della pagina come la si vede, ruotati di `r` gradi in senso antiorario. */
function sposta(x: number, y: number, dx: number, dy: number, r: number) {
  const a = (r * Math.PI) / 180
  return { x: x + dx * Math.cos(a) - dy * Math.sin(a), y: y + dx * Math.sin(a) + dy * Math.cos(a) }
}

/**
 * Copia del PDF col QR della commessa in basso a destra di ogni pagina e il
 * numero di commessa scritto sotto. L'originale non si tocca: questa copia si
 * mostra, si stampa e si scarica, ma non si archivia e non si invia.
 * Lancia se il PDF non si apre (cifrato o danneggiato): chi chiama mostra
 * l'originale.
 */
export async function timbraQrSuPdf(pdf: ArrayBuffer, qr: QrDocumento): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf.slice(0))
  const png = await doc.embedPng(
    await QRCode.toDataURL(qr.url, { margin: 2, width: 256, errorCorrectionLevel: 'M' })
  )
  const font = await doc.embedFont(StandardFonts.HelveticaBold)
  const larghezzaTesto = font.widthOfTextAtSize(qr.numero, CORPO_SCRITTA_PT)

  for (const page of doc.getPages()) {
    const box = page.getCropBox()
    const rotazione = page.getRotation().angle
    const d = posizioneQrSuPagina(box, rotazione, LATO_QR_PT, MARGINE_QR_PT)
    page.drawImage(png, { x: d.x, y: d.y, width: d.width, height: d.height, rotate: degrees(d.rotate) })

    // Scritta sotto il QR, su fondo bianco perche' resti leggibile sopra un disegno.
    const lv = d.rotate === 90 || d.rotate === 270 ? box.height : box.width
    const hv = d.rotate === 90 || d.rotate === 270 ? box.width : box.height
    const s = rettangoloVisto(
      box, rotazione,
      lv - MARGINE_QR_PT - LATO_QR_PT, hv - MARGINE_QR_PT, LATO_QR_PT, ALTEZZA_SCRITTA_PT
    )
    page.drawRectangle({
      x: s.x, y: s.y, width: s.width, height: s.height,
      rotate: degrees(s.rotate), color: rgb(1, 1, 1),
    })
    const t = sposta(s.x, s.y, Math.max(0, (LATO_QR_PT - larghezzaTesto) / 2), 2, s.rotate)
    page.drawText(qr.numero, {
      x: t.x, y: t.y, size: CORPO_SCRITTA_PT, font, color: rgb(0, 0, 0), rotate: degrees(s.rotate),
    })
  }

  const salvato = await doc.save()
  return new Uint8Array(salvato)
}
