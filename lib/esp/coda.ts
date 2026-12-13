// Prezzi ESP letti dai PC dell'ufficio: WinStudio mette la richiesta in coda e aspetta il lettore.
// Solo server (client di servizio, filtrato per organizzazione). Spec: 2026-12-13-lettore-esp-pc-design.md
import { getOrgId } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/service'
import { attendiEsito, lettoreAcceso, LETTORE_SPENTO_DOPO_MS, statoLettore, type EsitoEsp } from '@/lib/esp/lettore-regole'

export interface LettoreEsp {
  nome: string
  priorita: number
  ultimo_segnale_at: string | null
  ultimo_ok_at: string | null
  versione: string | null
  n_ordine: string | null
}

export async function getLettoriEsp(): Promise<LettoreEsp[]> {
  const { data, error } = await createServiceClient()
    .from('esp_lettori').select('nome, priorita, ultimo_segnale_at, ultimo_ok_at, versione, n_ordine')
    .eq('organization_id', await getOrgId()).order('priorita').order('nome')
  if (error) throw new Error(error.message)
  return (data ?? []) as LettoreEsp[]
}

/** PC del lettore con il loro stato, per Impostazioni → Collegamenti. */
export async function getStatoLettoriEsp(): Promise<(LettoreEsp & { acceso: boolean; problema: boolean; testo: string })[]> {
  const ora = Date.now()
  return (await getLettoriEsp()).map(l => ({ ...l, ...statoLettore(l.ultimo_segnale_at, l.ultimo_ok_at, ora) }))
}

/** Preventivo di prova su ESP del lettore che sta lavorando (acceso, priorita' migliore). */
export async function nOrdineLettoreAttivo(): Promise<string | null> {
  const ora = Date.now()
  const attivo = (await getLettoriEsp()).find(l => l.ultimo_ok_at && ora - Date.parse(l.ultimo_ok_at) <= LETTORE_SPENTO_DOPO_MS)
  return attivo?.n_ordine ?? null
}

/** Chiede un prezzo ai PC dell'ufficio; nessun PC acceso e in grado di entrare in Edilsider = 'spento' subito. */
export async function chiediPrezzoEsp(codice: string, reparto?: number | null): Promise<EsitoEsp> {
  const orgId = await getOrgId()
  const db = createServiceClient()
  const { data: lettori, error: e1 } = await db.from('esp_lettori').select('ultimo_ok_at').eq('organization_id', orgId)
  if (e1) return { esito: 'errore' }
  if (!lettoreAcceso((lettori ?? []).map(l => l.ultimo_ok_at as string | null), Date.now())) return { esito: 'spento' }

  const { data: r, error: e2 } = await db.from('esp_richieste')
    .insert({ organization_id: orgId, codice, reparto: reparto ?? null }).select('id').single()
  if (e2 || !r) return { esito: 'errore' }

  const esito = await attendiEsito(
    async () => {
      const { data } = await db.from('esp_richieste').select('stato, risultato, errore').eq('id', r.id).maybeSingle()
      return data as { stato: string; risultato: unknown; errore: string | null } | null
    },
    ms => new Promise(ok => setTimeout(ok, ms)),
    () => Date.now(),
  )
  // Non piu' attesa: il PC non deve leggerla dopo (la tolgo se nessuno l'ha ancora presa)
  if (esito.esito === 'scaduta') {
    await db.from('esp_richieste').update({ stato: 'errore', errore: 'WinStudio ha smesso di aspettare', finita_at: new Date().toISOString() })
      .eq('id', r.id).eq('stato', 'in_attesa')
  }
  return esito
}
