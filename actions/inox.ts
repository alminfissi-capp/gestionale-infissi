'use server'

// Vetrine inox in "Rilievi e progettazione": listino, progetti, vetrine, trasferimento.
// Spec: docs/superpowers/specs/2026-12-12-vetrine-inox-design.md
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import { listinoIniziale } from '@/lib/inox/listino'
import type { ListinoInox } from '@/types/inox'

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
