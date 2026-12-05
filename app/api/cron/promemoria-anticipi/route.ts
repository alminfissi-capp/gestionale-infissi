import { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { caricaContestoPromemoria, inviaPromemoria } from '@/lib/promemoria-anticipi-db'
import { giorniTra, sogliaDovuta } from '@/lib/promemoria-anticipi'

export const maxDuration = 120

/**
 * Giro giornaliero dei promemoria ai clienti delle fatture anticipate, chiamato
 * da pg_cron (migrazione 20261205100000) con il segreto del Vault del giro
 * fatture. Parte solo sugli anticipi con l'interruttore acceso, non rimborsati,
 * con email salvata e fattura non ancora pagata su Fatture in Cloud.
 */
export async function POST(request: NextRequest) {
  const svc = createServiceClient()
  const segreto = request.headers.get('x-cron-secret') ?? ''
  const { data: valido } = segreto
    ? await svc.rpc('cron_sync_fatture_valido', { p_segreto: segreto })
    : { data: false }
  if (!valido) return new Response('Unauthorized', { status: 401 })

  const { data: anticipi, error } = await svc
    .from('anticipi_fattura')
    .select('id, organization_id')
    .eq('promemoria_attivi', true)
    .eq('rimborsato', false)
    .not('data_scadenza', 'is', null)
    .not('promemoria_email', 'is', null)
  if (error) return Response.json({ errore: error.message }, { status: 500 })

  const esiti: { anticipo: string; esito: string }[] = []
  for (const a of anticipi ?? []) {
    const orgId = a.organization_id as string
    try {
      const c = await caricaContestoPromemoria(svc, orgId, a.id as string)
      if (!c || !c.scadenza || !c.email) continue
      if (c.fatturaPagata) { esiti.push({ anticipo: a.id, esito: 'fattura pagata' }); continue }
      const tipo = sogliaDovuta(giorniTra(c.oggi, c.scadenza), c.invii.map((i) => i.tipo))
      if (!tipo) continue
      await inviaPromemoria(svc, orgId, c, tipo, c.email)
      esiti.push({ anticipo: a.id, esito: `inviato ${tipo}` })
    } catch (e) {
      esiti.push({ anticipo: a.id, esito: e instanceof Error ? e.message : 'errore' })
    }
  }
  return Response.json({ esiti })
}
