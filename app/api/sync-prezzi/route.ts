import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { getOrgId } from '@/lib/auth'
import { chiediPrezzoEsp } from '@/lib/esp/coda'
import { rigaPrezzoDaEsp } from '@/lib/esp/lettore-regole'

export const maxDuration = 300

const MAX_ITEMS = 10
// Ogni articolo puo' attendere il PC fino a 90 s: oltre questo tempo il resto torna in coda (maxDuration 300)
const LIMITE_GIRO_MS = 200_000

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  const { items } = await request.json() as {
    items: { codice: string; reparto?: number | null }[]
  }
  const limited = items.slice(0, MAX_ITEMS)

  const orgId      = await getOrgId()

  // Aggiorna lo stato di una riga della coda (sorgente di verità condivisa)
  const setQueue = async (codice: string, status: string, prezzo: number | null = null) => {
    await supabase
      .from('catalogo_sync_queue')
      .update({ status, prezzo, updated_at: new Date().toISOString() })
      .eq('organization_id', orgId)
      .eq('codice', codice)
  }

  // Segna subito gli articoli del batch come "processing"
  await supabase
    .from('catalogo_sync_queue')
    .update({ status: 'processing', updated_at: new Date().toISOString() })
    .eq('organization_id', orgId)
    .in('codice', limited.map(i => i.codice))

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      const inizio = Date.now()
      for (const [i, { codice, reparto }] of limited.entries()) {
        if (Date.now() - inizio > LIMITE_GIRO_MS) {
          await supabase
            .from('catalogo_sync_queue')
            .update({ status: 'pending', updated_at: new Date().toISOString() })
            .eq('organization_id', orgId)
            .in('codice', limited.slice(i).map(x => x.codice))
          break
        }
        try {
          // Prezzo letto dai PC dell'ufficio (coda esp_richieste)
          const esito = await chiediPrezzoEsp(codice, reparto)
          if (esito.esito === 'non_trovato') { await setQueue(codice, 'not_found'); send({ codice, status: 'not_found' }); continue }
          if (esito.esito === 'scaduta')     { await setQueue(codice, 'timeout');   send({ codice, status: 'timeout' }); continue }
          if (esito.esito !== 'ok')          { await setQueue(codice, 'error');     send({ codice, status: 'error' }); continue }

          const json = esito.json
          const { campiArticolo, ...prezzi } = rigaPrezzoDaEsp(json)
          const priceRow = { organization_id: orgId, codice, ...prezzi }

          await supabase
            .from('catalogo_prezzi')
            .upsert(priceRow, { onConflict: 'organization_id,codice' })

          // totale = costo reale per 1 unità di magazzino (barra intera, accessorio, ecc.)
          if (Object.keys(campiArticolo).length > 0) {
            const service = createServiceClient()
            await service
              .from('catalogo_articoli')
              .update({ ...campiArticolo, updated_at: new Date().toISOString() })
              .eq('organization_id', orgId)
              .eq('codice', codice)
          }

          const finalStatus = priceRow.prezzo != null ? 'done' : 'no_price'
          await setQueue(codice, finalStatus, priceRow.prezzo)

          send({
            status:       finalStatus,
            fetched_at:   new Date().toISOString(),
            da_cache:     false,
            descrizione:  json.descrizione  ?? null,
            um:           json.um           ?? null,
            ...priceRow,
          })
        } catch {
          await setQueue(codice, 'error')
          send({ codice, status: 'error' })
        }
      }

      send({ status: 'done' })
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection':    'keep-alive',
    },
  })
}
