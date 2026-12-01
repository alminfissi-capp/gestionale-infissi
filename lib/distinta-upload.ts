import { createClient } from '@/lib/supabase/client'
import { getOrgIdPerUpload } from '@/actions/commesse'
import { caricaDistintaDalServer } from '@/actions/banche'

const LIMITE_BYTE = 20 * 1024 * 1024

/**
 * Carica la distinta (PDF) dell'anticipo dal browser dritto su Supabase, senza
 * passare dalle funzioni Vercel (limite ~4,5 MB). Restituisce il percorso da
 * registrare con `setDistintaAnticipo`; lancia un Error con il messaggio da mostrare.
 */
export async function caricaDistinta(file: File, anticipoId: string): Promise<string> {
  if (file.size > LIMITE_BYTE) throw new Error('File troppo grande (max 20 MB)')
  // Su iOS i file da cloud sono "pigri": arrayBuffer() li legge per intero prima dell'invio.
  const blob = new Blob([await file.arrayBuffer()], { type: 'application/pdf' })
  try {
    const orgId = await getOrgIdPerUpload()
    const path = `${orgId}/anticipi/${anticipoId}/${Date.now()}.pdf`
    const { error } = await createClient()
      .storage.from('commesse-docs')
      .upload(path, blob, { contentType: 'application/pdf' })
    if (error) throw error
    return path
  } catch {
    // Su telefono il client browser puo' non avere la sessione: si passa dal server.
    const fd = new FormData()
    fd.append('file', blob, 'distinta.pdf')
    fd.append('anticipoId', anticipoId)
    return caricaDistintaDalServer(fd)
  }
}
