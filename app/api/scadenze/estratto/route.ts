// Estratto scadenze in Excel (.xlsx) con le miniature degli allegati.
// Spec docs/superpowers/specs/2026-12-13-estratto-scadenze-design.md
import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { requireAccesso } from '@/lib/permessi'
import { createClient } from '@/lib/supabase/server'
import { oggiRoma } from '@/lib/fic/stato-pagamento'
import { leggiFiltri, nomeFileEstratto, totaliEstratto } from '@/lib/estratto-scadenze'
import { BUCKET_SCADENZE, getEstrattoScadenze } from '@/lib/estratto-scadenze-db'
import { creaExcelEstratto } from '@/lib/estratto-scadenze-excel'
import { aggiornaInParallelo } from '@/lib/inox/coda-prezzi'

export const maxDuration = 120

export async function GET(req: Request) {
  await requireAccesso('commesse')
  const filtri = leggiFiltri(Object.fromEntries(new URL(req.url).searchParams), oggiRoma())
  const righe = await getEstrattoScadenze(filtri)

  // Miniature: 6 alla volta, ridotte; un allegato che non si legge (es. HEIC) resta senza immagine
  const supabase = await createClient()
  const miniature: Record<string, Buffer> = {}
  const percorsi = [...new Set(righe.flatMap(r => (r.allegato ? [r.allegato] : [])))]
  await aggiornaInParallelo(percorsi, 6, async percorso => {
    const { data, error } = await supabase.storage.from(BUCKET_SCADENZE).download(percorso)
    if (error || !data) return false
    miniature[percorso] = await sharp(Buffer.from(await data.arrayBuffer())).rotate()
      .resize({ width: 240, height: 210, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
    return true
  }, () => false)

  const file = await creaExcelEstratto(righe, totaliEstratto(righe), filtri, miniature)
  const nome = `${nomeFileEstratto(filtri)}.xlsx`
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nome.replace(/[^\x20-\x7E]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
    },
  })
}
