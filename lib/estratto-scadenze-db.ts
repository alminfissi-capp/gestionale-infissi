// Lettura dal database per l'estratto scadenze (server: pagina di stampa e route Excel).
// Non e' una server action: la chiamano solo codice server che ha gia' controllato l'accesso.
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { getMyPermissions } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { oggiRoma, statoPagamento } from '@/lib/fic/stato-pagamento'
import { immagineAllegato, selezionaRighe, type FatturaEstratto, type FiltriEstratto, type RigaEstratto } from '@/lib/estratto-scadenze'
import type { CategoriaScadenza } from '@/types/commessa'
import type { StatoRata, TipoFatturaFornitore } from '@/types/fatture-fornitori'

export const BUCKET_SCADENZE = 'commesse-docs'
const BLOCCO = 200

type RigaScadenza = {
  id: string; data_scadenza: string | null; descrizione: string; fornitore: string; importo: number | string
  pagato: boolean; categoria: CategoriaScadenza; numero_rata: number | null; totale_rate: number | null
  foto_path: string | null; anteprima_path: string | null; annullata: boolean; conti_correnti: { nome: string } | null
}

const aBlocchi = <T,>(v: T[]) => Array.from({ length: Math.ceil(v.length / BLOCCO) }, (_, i) => v.slice(i * BLOCCO, (i + 1) * BLOCCO))

export async function getEstrattoScadenze(f: FiltriEstratto): Promise<RigaEstratto[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const periodo = `and(data_scadenza.gte.${f.dal},data_scadenza.lte.${f.al})`
  const scadenze = (await selectAll<Record<string, unknown>>((da, a) => {
    let q = supabase.from('scadenze')
      .select('id, data_scadenza, descrizione, fornitore, importo, pagato, categoria, numero_rata, totale_rate, foto_path, anteprima_path, annullata, conti_correnti(nome)')
      .eq('organization_id', orgId).in('categoria', f.categorie)
      .or(f.daProgrammare ? `${periodo},data_scadenza.is.null` : periodo)
    if (!f.annullate) q = q.eq('annullata', false)
    return q.order('id').range(da, a)
  })) as unknown as RigaScadenza[]

  // Fatture collegate: quote per scadenza, poi documenti con le rate per lo stato di pagamento
  // Chi non vede le Fatture fornitori non le vede neanche nell'estratto (come nelle righe delle scadenze)
  const { permessi } = await getMyPermissions()
  const vedeFatture = permessi.fatture_fornitori !== 'nessuno'
  const collegamenti: { scadenza_id: string; fic_documento_id: number | string; tipo_documento: TipoFatturaFornitore; importo: number | string }[] = []
  for (const ids of vedeFatture ? aBlocchi(scadenze.map(s => s.id)) : []) {
    collegamenti.push(...await selectAll<(typeof collegamenti)[number]>((da, a) =>
      supabase.from('scadenze_fatture').select('scadenza_id, fic_documento_id, tipo_documento, importo')
        .eq('organization_id', orgId).in('scadenza_id', ids).order('id').range(da, a)))
  }
  type Doc = { fic_id: number | string; tipo: TipoFatturaFornitore; numero: string | null; data: string; rate: { stato: StatoRata; scadenza: string | null }[] }
  const documenti = new Map<string, Doc>()
  for (const ids of aBlocchi([...new Set(collegamenti.map(c => Number(c.fic_documento_id)))])) {
    const righe = await selectAll<Doc>((da, a) =>
      supabase.from('fatture_fornitori').select('fic_id, tipo, numero, data, rate:fatture_fornitori_rate(stato, scadenza)')
        .eq('organization_id', orgId).in('fic_id', ids).order('id').range(da, a))
    for (const d of righe) documenti.set(`${Number(d.fic_id)}|${d.tipo}`, d)
  }
  const oggi = oggiRoma()
  const perScadenza = new Map<string, FatturaEstratto[]>()
  for (const c of collegamenti) {
    const d = documenti.get(`${Number(c.fic_documento_id)}|${c.tipo_documento}`)
    const quota = Number(c.importo) * (c.tipo_documento === 'nota_credito' ? -1 : 1)
    const riga: FatturaEstratto = d
      ? { tipo: d.tipo, numero: d.numero, data: d.data, quota, stato: statoPagamento(d.rate ?? [], oggi) }
      : { tipo: c.tipo_documento, numero: null, data: '', quota, stato: null }
    perScadenza.set(c.scadenza_id, [...(perScadenza.get(c.scadenza_id) ?? []), riga])
  }

  const righe: RigaEstratto[] = scadenze.map(s => ({
    id: s.id, data: s.data_scadenza, fornitore: s.fornitore ?? '', descrizione: s.descrizione ?? '',
    rata: s.numero_rata ? `rata ${s.numero_rata}${s.totale_rate ? ` di ${s.totale_rate}` : ''}` : null,
    categoria: s.categoria, conto: s.conti_correnti?.nome ?? null, importo: Number(s.importo),
    stato: s.annullata ? 'annullata' : s.pagato ? 'pagata' : 'da_pagare',
    fatture: (perScadenza.get(s.id) ?? []).sort((a, b) => a.data.localeCompare(b.data)),
    allegato: immagineAllegato(s.foto_path, s.anteprima_path),
  }))
  return selezionaRighe(righe, f)
}

/** URL firmati (1 ora) degli allegati da mostrare nella pagina di stampa */
export async function urlAllegati(paths: string[]): Promise<Record<string, string>> {
  const unici = [...new Set(paths)]
  if (!unici.length) return {}
  const supabase = await createClient()
  const out: Record<string, string> = {}
  for (const blocco of aBlocchi(unici)) {
    const { data } = await supabase.storage.from(BUCKET_SCADENZE).createSignedUrls(blocco, 3600)
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  }
  return out
}
