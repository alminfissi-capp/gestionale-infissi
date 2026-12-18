// Lettura delle voci delle commesse calcolate da FP PRO (file JOB e DXF dell'archivio), in sola lettura.
// Usato da banco-prova.ts (prezzi) e banco-trasmittanza.ts (certificati).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { XMLParser } from 'fast-xml-parser'
import { OPZIONI_XML } from '../../lib/fppro/strutture-xml'
import { sezioneDaDxf } from '../../lib/fppro/dxf-sezione'

export const ARCHIVIO = 'C:\\FP_PRO\\ARCHIVI_EDILSIDER_NEW'
export const USCITA = 'C:\\WinStudioPonte\\banco'

type Riga = Record<string, unknown>

export const leggiXml = (file: string) => new XMLParser(OPZIONI_XML).parse(
  new TextDecoder('windows-1252').decode(readFileSync(file))
    .replace(/<picture[^>]*>[\s\S]*?<\/picture>/g, '').replace(/<picture_alt_sight[^>]*>[\s\S]*?<\/picture_alt_sight>/g, ''),
) as { FP_JOBRECORD: Riga & { FP_TREE: unknown } }

/** Mano usata da FP PRO: le righe con Apertura confermate dicono il lato. */
export function manoDa(xml: string): 'sx' | 'dx' | null {
  let dx = 0
  let sx = 0
  for (const m of xml.matchAll(/<FP_FITTING [^>]*>/g)) {
    const a = /Apertura="(\d)"/.exec(m[0])?.[1]
    if (!a || !/Confirmed="1"/.test(m[0])) continue
    if (a === '1') dx++
    if (a === '2') sx++
  }
  return dx > sx ? 'dx' : sx > dx ? 'sx' : null
}

const sezioni = new Map<string, { vista: number; aletta: number } | null>()
/** Sezione (vista, aletta) dal DXF dell'archivio, per percorso relativo del pezzo (es. AL_62UP\UP61810.DXF). */
export function sezioneArchivio(dxf: string) {
  if (!sezioni.has(dxf)) {
    try {
      const sez = sezioneDaDxf(new TextDecoder('windows-1252').decode(readFileSync(join(ARCHIVIO, 'DXF', dxf))))
      sezioni.set(dxf, sez ? { vista: sez.vista, aletta: sez.aletta } : null)
    } catch {
      sezioni.set(dxf, null)
    }
  }
  return sezioni.get(dxf) ?? null
}

/** Cartella JOB della commessa e file della voce nv (null se non c'e'). */
export function fileJobVoce(nome: string, nv: number): string | null {
  const cartella = join(ARCHIVIO, 'JOB', nome)
  if (!existsSync(cartella)) return null
  const file = readdirSync(cartella).find(f => new RegExp(`_jobrecord_0*${nv}\\.xml$`, 'i').test(f))
  return file ? join(cartella, file) : null
}

/** File JOB di tutte le voci della commessa, con il numero di voce. */
export function fileJobCommessa(nome: string): { nv: number; file: string }[] {
  const cartella = join(ARCHIVIO, 'JOB', nome)
  if (!existsSync(cartella)) return []
  return readdirSync(cartella).flatMap(f => {
    const m = /_jobrecord_0*(\d+)\.xml$/i.exec(f)
    return m ? [{ nv: Number(m[1]), file: join(cartella, f) }] : []
  })
}
