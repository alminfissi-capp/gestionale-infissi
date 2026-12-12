'use server'

// Vetrine inox in "Rilievi e progettazione": listino, progetti, vetrine, trasferimento.
// Spec: docs/superpowers/specs/2026-12-12-vetrine-inox-design.md
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { intervalloPagina } from '@/lib/paginazione'
import { applicaListino, listinoIniziale, nuovaVetrina } from '@/lib/inox/listino'
import { calcolaVetrina, profiloConPercentuali } from '@/lib/inox/costi'
import { nomeCliente } from '@/lib/inox/cliente'
import type { ProfiloCalcolo, PercentualiCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ListinoInox, MinutiFasi, ProgettoInoxRow, VetrinaInoxRow } from '@/types/inox'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'
import type { ProgettoInox } from '@/lib/inox/motore'

type Esito<T = { ok: true }> = Promise<T | { errore: string }>
const messaggio = (e: unknown, riserva: string) => (e instanceof Error ? e.message : riserva)
const controlla = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

/** Listino completo: le chiavi mancanti (listino salvato prima di una novita') prendono i valori iniziali */
function completaListino(dati: Partial<ListinoInox> | null | undefined): ListinoInox {
  const base = listinoIniziale()
  if (!dati) return base
  return {
    prices: { ...base.prices, ...(dati.prices ?? {}), kg: { ...base.prices.kg, ...(dati.prices?.kg ?? {}) }, over: { ...(dati.prices?.over ?? base.prices.over) } },
    vetri: { ...base.vetri, ...(dati.vetri ?? {}) },
    acc: Array.isArray(dati.acc) ? dati.acc : base.acc,
    cut: { ...base.cut, ...(dati.cut ?? {}) },
  }
}

export async function getListinoInox(): Esito<ListinoInox> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data, error } = await supabase.from('inox_listino').select('dati').eq('organization_id', orgId).maybeSingle()
    controlla(error)
    return completaListino(data?.dati as Partial<ListinoInox> | null)
  } catch (e) {
    return { errore: messaggio(e, 'Listino inox non disponibile') }
  }
}

export async function salvaListinoInox(l: ListinoInox): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('inox_listino')
      .upsert({ organization_id: orgId, dati: completaListino(l), updated_at: new Date().toISOString() }, { onConflict: 'organization_id' })
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Listino inox non salvato') }
  }
}

/* ---------------- profilo di calcolo (come calcolaRilievoFp) ---------------- */

const num = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? 0 : Number(v))
type Supabase = Awaited<ReturnType<typeof createClient>>

async function profiliPer(supabase: Supabase, orgId: string, ids: number[]): Promise<Map<number, ProfiloCalcolo>> {
  const out = new Map<number, ProfiloCalcolo>()
  const unici = [...new Set(ids.filter(n => Number.isFinite(n)))]
  if (unici.length === 0) return out
  const { data, error } = await supabase.from('fp_config_prev').select('*').eq('organization_id', orgId).in('fp_id', unici)
  controlla(error)
  for (const c of data ?? []) {
    out.set(c.fp_id as number, {
      spese_generali: num(c.spese_generali), utile: num(c.utile), provvigione: num(c.provvigione),
      costo_taglio: num(c.costo_taglio), costo_lavorazione: num(c.costo_lavorazione), costo_montaggio: num(c.costo_montaggio),
      costo_assemblaggio: num(c.costo_assemblaggio), costo_posa: num(c.costo_posa), imballo: num(c.imballo), viaggio: num(c.viaggio),
      materiali_vari: num(c.materiali_vari), altro: num(c.altro),
    })
  }
  return out
}

/** Profilo del progetto con le sue percentuali; null se il profilo FP non c'e' (FP PRO non sincronizzato) */
export async function getProfiloCalcoloInox(configPrevFpId: number | null, percentuali: PercentualiCalcolo | null): Esito<{ profilo: ProfiloCalcolo | null }> {
  await requireAccesso('rilievo')
  try {
    if (configPrevFpId === null) return { profilo: null }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const base = (await profiliPer(supabase, orgId, [configPrevFpId])).get(configPrevFpId)
    return { profilo: base ? profiloConPercentuali(base, percentuali) : null }
  } catch (e) {
    return { errore: messaggio(e, 'Profilo di calcolo non disponibile') }
  }
}

/** Profilo di partenza dei progetti nuovi: ALM2026, altrimenti il primo (come i rilievi) */
async function profiloPredefinito(supabase: Supabase, orgId: string): Promise<number | null> {
  const { data, error } = await supabase.from('fp_config_prev').select('fp_id, nome').eq('organization_id', orgId).eq('presente', true).order('fp_id')
  controlla(error)
  const righe = data ?? []
  return (righe.find(r => r.nome === 'ALM2026') ?? righe[0])?.fp_id as number | undefined ?? null
}

const imponibileVetrina = (v: Pick<VetrinaInoxRow, 'progetto' | 'minuti' | 'quantita'>, profilo: ProfiloCalcolo | null) =>
  profilo ? calcolaVetrina(v.progetto, v.minuti, profilo).voce.prezzo.imponibile * (v.quantita || 1) : 0

/* ---------------- progetti ---------------- */

export interface ProgettoInoxElenco {
  id: string
  nome: string
  cliente_snapshot: ClienteSnapshotRilievo
  vetrine: number
  imponibile: number
  updated_at: string
}

export async function getProgettiInox(pagina: number): Esito<{ righe: ProgettoInoxElenco[]; totale: number }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const [da, a] = intervalloPagina(pagina)
    const { data, error, count } = await supabase.from('inox_progetti')
      .select('id, nome, cliente_snapshot, config_prev_fp_id, percentuali, updated_at', { count: 'exact' })
      .eq('organization_id', orgId).order('updated_at', { ascending: false }).order('id').range(da, a)
    controlla(error)
    const progetti = data ?? []
    const vetrine = progetti.length === 0 ? [] : await selectAll<Pick<VetrinaInoxRow, 'progetto_id' | 'progetto' | 'minuti' | 'quantita'>>((x, y) =>
      supabase.from('inox_vetrine').select('progetto_id, progetto, minuti, quantita').eq('organization_id', orgId)
        .in('progetto_id', progetti.map(p => p.id as string)).order('id').range(x, y))
    const profili = await profiliPer(supabase, orgId, progetti.map(p => p.config_prev_fp_id as number))
    return {
      totale: count ?? progetti.length,
      righe: progetti.map(p => {
        const base = profili.get(p.config_prev_fp_id as number)
        const profilo = base ? profiloConPercentuali(base, p.percentuali as PercentualiCalcolo | null) : null
        const sue = vetrine.filter(v => v.progetto_id === p.id)
        return {
          id: p.id as string, nome: p.nome as string, cliente_snapshot: p.cliente_snapshot as ClienteSnapshotRilievo,
          vetrine: sue.length, imponibile: sue.reduce((s, v) => s + imponibileVetrina(v, profilo), 0), updated_at: p.updated_at as string,
        }
      }),
    }
  } catch (e) {
    return { errore: messaggio(e, 'Progetti inox non disponibili') }
  }
}

export async function creaProgettoInox(nome: string, cliente: ClienteSnapshotRilievo): Esito<{ id: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const listino = await getListinoInox()
    if ('errore' in listino) return listino
    const { data, error } = await supabase.from('inox_progetti').insert({
      organization_id: orgId, nome: nome.trim() || nomeCliente(cliente) || 'Progetto inox', cliente_snapshot: cliente,
      config_prev_fp_id: await profiloPredefinito(supabase, orgId), listino,
    }).select('id').single()
    controlla(error)
    revalidatePath('/rilievo/inox')
    return { id: (data as { id: string }).id }
  } catch (e) {
    return { errore: messaggio(e, 'Progetto non creato') }
  }
}

export async function getProgettoInox(id: string): Esito<{ progetto: ProgettoInoxRow; vetrine: VetrinaInoxRow[] }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data, error } = await supabase.from('inox_progetti').select('*').eq('organization_id', orgId).eq('id', id).maybeSingle()
    controlla(error)
    if (!data) return { errore: 'Progetto non trovato' }
    const vetrine = await selectAll<VetrinaInoxRow>((x, y) => supabase.from('inox_vetrine').select('*')
      .eq('organization_id', orgId).eq('progetto_id', id).order('ordine').order('created_at').order('id').range(x, y))
    const progetto = { ...(data as ProgettoInoxRow), listino: completaListino(data.listino as Partial<ListinoInox>) }
    return { progetto, vetrine }
  } catch (e) {
    return { errore: messaggio(e, 'Progetto non disponibile') }
  }
}

export async function aggiornaProgettoInox(id: string, campi: Partial<Pick<ProgettoInoxRow, 'nome' | 'cliente_snapshot' | 'config_prev_fp_id' | 'percentuali'>>): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    if (campi.nome !== undefined && !campi.nome.trim()) return { errore: 'Scrivi il nome del progetto' }
    const { error } = await supabase.from('inox_progetti').update({ ...campi, updated_at: new Date().toISOString() })
      .eq('organization_id', orgId).eq('id', id)
    controlla(error)
    revalidatePath('/rilievo/inox')
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Progetto non aggiornato') }
  }
}

/** Ricopia il listino inox corrente nel progetto e lo riapplica a ogni vetrina */
export async function aggiornaPrezziDalListino(id: string): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const listino = await getListinoInox()
    if ('errore' in listino) return listino
    const ora = new Date().toISOString()
    const { error } = await supabase.from('inox_progetti').update({ listino, updated_at: ora }).eq('organization_id', orgId).eq('id', id)
    controlla(error)
    const { data: vetrine, error: eV } = await supabase.from('inox_vetrine').select('id, progetto').eq('organization_id', orgId).eq('progetto_id', id)
    controlla(eV)
    for (const v of vetrine ?? []) {
      const { error: eU } = await supabase.from('inox_vetrine').update({ progetto: applicaListino(v.progetto as ProgettoInox, listino), updated_at: ora })
        .eq('organization_id', orgId).eq('id', v.id as string)
      controlla(eU)
    }
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Prezzi non aggiornati') }
  }
}

export async function eliminaProgettoInox(id: string): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('inox_progetti').delete().eq('organization_id', orgId).eq('id', id)
    controlla(error)
    revalidatePath('/rilievo/inox')
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Progetto non eliminato') }
  }
}

/* ---------------- vetrine ---------------- */

async function toccaProgetto(supabase: Supabase, orgId: string, progettoId: string) {
  await supabase.from('inox_progetti').update({ updated_at: new Date().toISOString() }).eq('organization_id', orgId).eq('id', progettoId)
}

export async function creaVetrina(progettoId: string): Esito<{ id: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: p, error } = await supabase.from('inox_progetti').select('nome, cliente_snapshot, listino').eq('organization_id', orgId).eq('id', progettoId).maybeSingle()
    controlla(error)
    if (!p) return { errore: 'Progetto non trovato' }
    const { count } = await supabase.from('inox_vetrine').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).eq('progetto_id', progettoId)
    const n = (count ?? 0) + 1
    const progetto = nuovaVetrina(completaListino(p.listino as Partial<ListinoInox>), `${p.nome as string} – vetrina ${n}`, nomeCliente(p.cliente_snapshot as ClienteSnapshotRilievo))
    const { data, error: eI } = await supabase.from('inox_vetrine').insert({ organization_id: orgId, progetto_id: progettoId, ordine: n, progetto, minuti: {} }).select('id').single()
    controlla(eI)
    await toccaProgetto(supabase, orgId, progettoId)
    return { id: (data as { id: string }).id }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non creata') }
  }
}

export async function duplicaVetrina(id: string): Esito<{ id: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: v, error } = await supabase.from('inox_vetrine').select('progetto_id, posizione, quantita, progetto, minuti, ordine').eq('organization_id', orgId).eq('id', id).maybeSingle()
    controlla(error)
    if (!v) return { errore: 'Vetrina non trovata' }
    const { data, error: eI } = await supabase.from('inox_vetrine').insert({ ...v, organization_id: orgId, ordine: (v.ordine as number) + 1, posizione: v.posizione ? `${v.posizione} (copia)` : '' }).select('id').single()
    controlla(eI)
    await toccaProgetto(supabase, orgId, v.progetto_id as string)
    return { id: (data as { id: string }).id }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non duplicata') }
  }
}

export async function eliminaVetrina(id: string): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('inox_vetrine').delete().eq('organization_id', orgId).eq('id', id)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non eliminata') }
  }
}

export async function getVetrina(id: string): Esito<{ vetrina: VetrinaInoxRow; progetto: ProgettoInoxRow }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: v, error } = await supabase.from('inox_vetrine').select('*').eq('organization_id', orgId).eq('id', id).maybeSingle()
    controlla(error)
    if (!v) return { errore: 'Vetrina non trovata' }
    const { data: p, error: eP } = await supabase.from('inox_progetti').select('*').eq('organization_id', orgId).eq('id', v.progetto_id as string).maybeSingle()
    controlla(eP)
    if (!p) return { errore: 'Progetto non trovato' }
    return { vetrina: v as VetrinaInoxRow, progetto: { ...(p as ProgettoInoxRow), listino: completaListino(p.listino as Partial<ListinoInox>) } }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non disponibile') }
  }
}

export async function salvaVetrina(id: string, campi: Partial<{ progetto: ProgettoInox; minuti: Partial<MinutiFasi>; posizione: string; quantita: number }>): Esito<{ updated_at: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    if (campi.quantita !== undefined && !(Number.isInteger(campi.quantita) && campi.quantita > 0)) return { errore: 'La quantità deve essere almeno 1' }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const updated_at = new Date().toISOString()
    const { data, error } = await supabase.from('inox_vetrine').update({ ...campi, updated_at }).eq('organization_id', orgId).eq('id', id).select('progetto_id').maybeSingle()
    controlla(error)
    if (!data) return { errore: 'Vetrina non trovata' }
    await toccaProgetto(supabase, orgId, data.progetto_id as string)
    return { updated_at }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non salvata') }
  }
}
