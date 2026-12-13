// Miniatura di un allegato di scadenza per la pagina di stampa dell'estratto: la foto originale puo'
// pesare MB, la stampa ne mostra 25 mm. Solo percorsi della propria organizzazione.
import { NextResponse } from 'next/server'
import { requireAccesso } from '@/lib/permessi'
import { getOrgId } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { percorsoDellOrg } from '@/lib/estratto-scadenze'
import { BUCKET_SCADENZE } from '@/lib/estratto-scadenze-db'
import { miniaturaJpeg } from '@/lib/estratto-scadenze-miniatura'

export async function GET(req: Request) {
  await requireAccesso('commesse')
  const percorso = new URL(req.url).searchParams.get('p') ?? ''
  if (!percorsoDellOrg(percorso, await getOrgId())) return new NextResponse(null, { status: 404 })
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(BUCKET_SCADENZE).download(percorso)
  if (error || !data) return new NextResponse(null, { status: 404 })
  try {
    const jpeg = await miniaturaJpeg(Buffer.from(await data.arrayBuffer()))
    return new NextResponse(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } })
  } catch {
    // HEIC o file non leggibile: la cella resta vuota
    return new NextResponse(null, { status: 415 })
  }
}
