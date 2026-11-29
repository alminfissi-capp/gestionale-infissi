import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFDict, PDFName, degrees } from 'pdf-lib'
import { timbraQrSuPdf } from './qr-pdf'

const qr = { url: 'https://gestionale-infissi.vercel.app/produzione/abc', numero: '45-2026' }

async function pdfDiProva(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create()
  doc.addPage([595, 842])
  doc.addPage([842, 595]).setRotation(degrees(90))
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function immaginiDellaPagina(page: ReturnType<PDFDocument['getPages']>[number]): number {
  const xobj = page.node.Resources()?.lookup(PDFName.of('XObject'))
  return xobj instanceof PDFDict ? xobj.keys().length : 0
}

describe('timbraQrSuPdf', () => {
  it('mette un QR su ogni pagina e non cambia il numero di pagine', async () => {
    const out = await timbraQrSuPdf(await pdfDiProva(), qr)
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(2)
    for (const p of doc.getPages()) expect(immaginiDellaPagina(p)).toBe(1)
  })

  it('non tocca il PDF di partenza', async () => {
    const originale = await pdfDiProva()
    const copia = new Uint8Array(originale.slice(0))
    await timbraQrSuPdf(originale, qr)
    expect(new Uint8Array(originale)).toEqual(copia)
  })

  it("rifiuta un file che non e' un PDF", async () => {
    const nonPdf = new TextEncoder().encode('ciao').buffer as ArrayBuffer
    await expect(timbraQrSuPdf(nonPdf, qr)).rejects.toThrow()
  })
})
