'use server'

// Serie attivate e cartelle di accessori per la voce disegnata del rilievo.
// Spec: docs/superpowers/specs/2026-12-08-serie-e-cartelle-accessori-design.md
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { selectAll } from '@/lib/supabase/paginate'
import type { ElencoSerieAccessori } from '@/types/rilievo-serie'

type Esito<T = { ok: true }> = Promise<T | { errore: string }>
const messaggio = (e: unknown, riserva: string) => (e instanceof Error ? e.message : riserva)
const controlla = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

/** Tutto in una lettura: serie attive, cartelle (anche di serie disattivate) e i loro accessori. */
export async function leggiSerieAccessori(): Esito<ElencoSerieAccessori> {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const [serie, cartelle, voci] = await Promise.all([
      selectAll<{ id: string; serie_fp_id: number; ordine: number }>((da, a) => supabase.from('rilievo_serie_attive')
        .select('id, serie_fp_id, ordine').eq('organization_id', orgId).order('ordine').order('id').range(da, a)),
      selectAll<{ id: string; serie_fp_id: number | null; nome: string; ordine: number }>((da, a) => supabase.from('rilievo_cartelle_accessori')
        .select('id, serie_fp_id, nome, ordine').eq('organization_id', orgId).order('ordine').order('id').range(da, a)),
      selectAll<{ id: string; cartella_id: string; codice: string; serie_accessorio: string; descrizione: string | null; ordine: number }>((da, a) =>
        supabase.from('rilievo_cartelle_accessori_voci').select('id, cartella_id, codice, serie_accessorio, descrizione, ordine')
          .eq('organization_id', orgId).order('ordine').order('id').range(da, a)),
    ])
    return {
      serie: serie.map(s => ({ id: s.id, serieFpId: s.serie_fp_id, ordine: s.ordine })),
      cartelle: cartelle.map(c => ({
        id: c.id, serieFpId: c.serie_fp_id, nome: c.nome, ordine: c.ordine,
        voci: voci.filter(v => v.cartella_id === c.id)
          .map(v => ({ id: v.id, codice: v.codice, serieAccessorio: v.serie_accessorio, descrizione: v.descrizione, ordine: v.ordine })),
      })),
    }
  } catch (e) {
    return { errore: messaggio(e, 'Serie e cartelle non disponibili') }
  }
}

async function prossimoOrdine(tabella: string, filtro: Record<string, string | number | null>): Promise<number> {
  const supabase = await createClient()
  let q = supabase.from(tabella).select('ordine')
  for (const [k, v] of Object.entries(filtro)) q = v === null ? q.is(k, null) : q.eq(k, v)
  const { data, error } = await q.order('ordine', { ascending: false }).limit(1)
  controlla(error)
  return ((data?.[0] as { ordine: number } | undefined)?.ordine ?? -1) + 1
}

export async function attivaSerie(serieFpId: number): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const ordine = await prossimoOrdine('rilievo_serie_attive', { organization_id: orgId })
    const { error } = await supabase.from('rilievo_serie_attive')
      .upsert({ organization_id: orgId, serie_fp_id: serieFpId, ordine }, { onConflict: 'organization_id,serie_fp_id', ignoreDuplicates: true })
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Serie non attivata') }
  }
}

/** Le cartelle della serie restano: riattivandola tornano. */
export async function disattivaSerie(serieFpId: number): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('rilievo_serie_attive').delete().eq('organization_id', orgId).eq('serie_fp_id', serieFpId)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Serie non disattivata') }
  }
}

/** Scambia l'ordine col vicino (verso -1 = su, 1 = giu'), dentro le righe date. */
async function scambia(tabella: string, righe: { id: string; ordine: number }[], id: string, verso: -1 | 1) {
  const i = righe.findIndex(r => r.id === id)
  const j = i + verso
  if (i < 0 || j < 0 || j >= righe.length) return
  const supabase = await createClient()
  // Ordini uguali (righe vecchie) non si scambierebbero: si usano le posizioni.
  const [a, b] = [righe[i], righe[j]]
  const r1 = await supabase.from(tabella).update({ ordine: j }).eq('id', a.id)
  controlla(r1.error)
  const r2 = await supabase.from(tabella).update({ ordine: i }).eq('id', b.id)
  controlla(r2.error)
  for (const [k, r] of righe.entries()) {
    if (k !== i && k !== j && r.ordine !== k) controlla((await supabase.from(tabella).update({ ordine: k }).eq('id', r.id)).error)
  }
}

export async function spostaSerie(serieFpId: number, verso: -1 | 1): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data, error } = await supabase.from('rilievo_serie_attive').select('id, serie_fp_id, ordine')
      .eq('organization_id', orgId).order('ordine').order('id')
    controlla(error)
    const righe = (data ?? []) as { id: string; serie_fp_id: number; ordine: number }[]
    const riga = righe.find(r => r.serie_fp_id === serieFpId)
    if (riga) await scambia('rilievo_serie_attive', righe, riga.id, verso)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Ordine non cambiato') }
  }
}

/** serieFpId null = cartella generica (vale per tutte le serie) */
export async function creaCartella(serieFpId: number | null, nome: string): Esito<{ id: string }> {
  try {
    if (!nome.trim()) return { errore: 'Scrivi il nome della cartella' }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const ordine = await prossimoOrdine('rilievo_cartelle_accessori', { organization_id: orgId, serie_fp_id: serieFpId })
    const { data, error } = await supabase.from('rilievo_cartelle_accessori')
      .insert({ organization_id: orgId, serie_fp_id: serieFpId, nome: nome.trim(), ordine }).select('id').single()
    controlla(error)
    return { id: (data as { id: string }).id }
  } catch (e) {
    return { errore: messaggio(e, 'Cartella non creata') }
  }
}

export async function rinominaCartella(id: string, nome: string): Esito {
  try {
    if (!nome.trim()) return { errore: 'Scrivi il nome della cartella' }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('rilievo_cartelle_accessori')
      .update({ nome: nome.trim(), updated_at: new Date().toISOString() }).eq('id', id).eq('organization_id', orgId)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Cartella non rinominata') }
  }
}

/** Cancella la cartella e i suoi accessori (a cascata). */
export async function eliminaCartella(id: string): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('rilievo_cartelle_accessori').delete().eq('id', id).eq('organization_id', orgId)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Cartella non eliminata') }
  }
}

export async function spostaCartella(id: string, verso: -1 | 1): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: c, error: e1 } = await supabase.from('rilievo_cartelle_accessori').select('serie_fp_id')
      .eq('id', id).eq('organization_id', orgId).single()
    controlla(e1)
    const serie = (c as { serie_fp_id: number | null }).serie_fp_id
    const base = supabase.from('rilievo_cartelle_accessori').select('id, ordine').eq('organization_id', orgId)
    const { data, error } = await (serie === null ? base.is('serie_fp_id', null) : base.eq('serie_fp_id', serie)).order('ordine').order('id')
    controlla(error)
    await scambia('rilievo_cartelle_accessori', (data ?? []) as { id: string; ordine: number }[], id, verso)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Ordine non cambiato') }
  }
}

/** Lo stesso codice due volte nella stessa cartella resta una riga sola. */
export async function aggiungiVoceCartella(
  cartellaId: string, a: { codice: string; descrizione: string | null; serie: string | null },
): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const ordine = await prossimoOrdine('rilievo_cartelle_accessori_voci', { organization_id: orgId, cartella_id: cartellaId })
    const { error } = await supabase.from('rilievo_cartelle_accessori_voci').upsert({
      organization_id: orgId, cartella_id: cartellaId, codice: a.codice, serie_accessorio: a.serie ?? '', descrizione: a.descrizione, ordine,
    }, { onConflict: 'cartella_id,codice,serie_accessorio', ignoreDuplicates: true })
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Accessorio non aggiunto') }
  }
}

export async function togliVoceCartella(id: string): Esito {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('rilievo_cartelle_accessori_voci').delete().eq('id', id).eq('organization_id', orgId)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Accessorio non tolto') }
  }
}
