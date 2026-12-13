// Miniatura JPEG di un allegato (server, sharp): stessa riduzione per la stampa e per l'Excel.
import sharp from 'sharp'

/** 2× la misura mostrata, qualita' 60: nitida in stampa e leggera (risposte Vercel max 4,5 MB) */
export async function miniaturaJpeg(file: Buffer): Promise<Buffer> {
  return sharp(file).rotate().resize({ width: 180, height: 156, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 60 }).toBuffer()
}
