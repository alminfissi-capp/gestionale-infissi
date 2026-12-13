// Lettura dell'archivio inox dal database (server). Usato da actions/inox.ts e actions/inox-archivio.ts.
import type { createClient } from '@/lib/supabase/server'
import { getMyPermissions } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { listinoIniziale } from '@/lib/inox/listino'
import { articoliDaListino, impostazioniDaListino, urlFotoMagazzino, type ImpostazioniInox } from '@/lib/inox/archivio'
import type { ArticoloInox, ListinoInox } from '@/types/inox'

type Client = Awaited<ReturnType<typeof createClient>>

export const COLONNE_ARTICOLO = 'id, tipo, codice, codice_esp, reparto_esp, stato_codice, tubo, finitura, descrizione, immagine_url, um_esp, lunghezza_barra_mm, prezzo_esp, prezzo_at, prezzo_errore, costo_manuale, spessore, q, m, ordine, fornitore_id'

const numero = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

/** Le colonne numeric arrivano come stringa o numero: sempre numero o null */
export function rigaArticolo(r: Record<string, unknown>): ArticoloInox {
  return {
    ...(r as unknown as ArticoloInox),
    reparto_esp: numero(r.reparto_esp), lunghezza_barra_mm: numero(r.lunghezza_barra_mm), prezzo_esp: numero(r.prezzo_esp),
    costo_manuale: numero(r.costo_manuale), spessore: numero(r.spessore), q: numero(r.q), ordine: Number(r.ordine ?? 0),
    fornitore_id: (r.fornitore_id as string | null | undefined) ?? null,
    fornitore_nome: null, prezzo_catalogo: null, um_catalogo: null, fuori_catalogo: false,
  }
}

export interface RigaPrezzoCatalogo { codice: string; prezzo_acquisto: unknown; um: string | null; immagine_url: string | null; foto_url: string | null }

/** Righe di altri fornitori: prezzo, unita' e foto dal catalogo del Magazzino (unica fonte del prezzo) */
export function arricchisciDaCatalogo(articoli: ArticoloInox[], catalogo: RigaPrezzoCatalogo[], fornitori: { id: string; nome: string }[], baseSupabase?: string): ArticoloInox[] {
  const perCodice = new Map(catalogo.map(c => [c.codice, c]))
  const nomi = new Map(fornitori.map(f => [f.id, f.nome]))
  return articoli.map(a => {
    if (!a.fornitore_id) return a
    const c = a.codice ? perCodice.get(a.codice) : undefined
    if (!c) return { ...a, fornitore_nome: nomi.get(a.fornitore_id) ?? null, prezzo_catalogo: null, um_catalogo: null, fuori_catalogo: true }
    return {
      ...a, fornitore_nome: nomi.get(a.fornitore_id) ?? null, prezzo_catalogo: numero(c.prezzo_acquisto), um_catalogo: c.um,
      immagine_url: urlFotoMagazzino(c.foto_url, baseSupabase) ?? c.immagine_url ?? a.immagine_url, fuori_catalogo: false,
    }
  })
}

/** Legge dal Magazzino prezzi e fornitori delle righe collegate ad altri fornitori */
export async function conPrezziCatalogo(supabase: Client, orgId: string, articoli: ArticoloInox[]): Promise<ArticoloInox[]> {
  const codici = [...new Set(articoli.filter(a => a.fornitore_id && a.codice).map(a => a.codice!))]
  if (!codici.length) return articoli
  const catalogo: RigaPrezzoCatalogo[] = []
  for (let i = 0; i < codici.length; i += 200) {
    const { data, error } = await supabase.from('catalogo_articoli').select('codice, prezzo_acquisto, um, immagine_url, foto_url')
      .eq('organization_id', orgId).in('codice', codici.slice(i, i + 200))
    if (error) throw new Error(error.message)
    catalogo.push(...((data ?? []) as RigaPrezzoCatalogo[]))
  }
  const { data: fornitori, error } = await supabase.from('fornitori').select('id, nome').eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  return arricchisciDaCatalogo(articoli, catalogo, (fornitori ?? []) as { id: string; nome: string }[], process.env.NEXT_PUBLIC_SUPABASE_URL)
}

/** Listino completo: le chiavi mancanti (listino salvato prima di una novita') prendono i valori iniziali */
export function completaListino(dati: Partial<ListinoInox> | null | undefined): ListinoInox {
  const base = listinoIniziale()
  if (!dati) return base
  return {
    prices: { ...base.prices, ...(dati.prices ?? {}), kg: { ...base.prices.kg, ...(dati.prices?.kg ?? {}) }, over: { ...(dati.prices?.over ?? base.prices.over) } },
    // Un listino fatto dall'archivio (ha gli spessori) ha gia' tutti i suoi vetri: niente vetri iniziali aggiunti
    vetri: dati.spessori ? { ...(dati.vetri ?? {}) } : { ...base.vetri, ...(dati.vetri ?? {}) },
    acc: Array.isArray(dati.acc) ? dati.acc : base.acc,
    cut: { ...base.cut, ...(dati.cut ?? {}) },
    ...(dati.spessori ? { spessori: { ...dati.spessori } } : {}),
  }
}

/**
 * Archivio e impostazioni dell'organizzazione. La prima volta (dati.archivio assente) l'archivio nasce dal
 * listino scritto a mano e si segna, cosi' svuotarlo non lo fa rinascere. Il segno si prende PRIMA di creare
 * le righe e in modo atomico (due aperture insieme: una sola crea); chi ha sola lettura vede la bozza senza scrivere.
 */
export async function caricaArchivio(supabase: Client, orgId: string, scrive: boolean): Promise<{ articoli: ArticoloInox[]; impostazioni: ImpostazioniInox }> {
  const { data: riga, error } = await supabase.from('inox_listino').select('dati').eq('organization_id', orgId).maybeSingle()
  if (error) throw new Error(error.message)
  const dati = (riga?.dati ?? null) as (Partial<ListinoInox> & { archivio?: boolean }) | null
  const listino = completaListino(dati)
  const impostazioni = impostazioniDaListino(listino)
  if (!dati?.archivio) {
    const bozza = articoliDaListino(listino)
    if (!scrive) return { articoli: bozza.map((a, i) => ({ ...a, id: `bozza-${i}` })), impostazioni }
    const ora = new Date().toISOString()
    const presa = riga
      ? await supabase.from('inox_listino').update({ dati: { ...listino, archivio: true }, updated_at: ora })
          .eq('organization_id', orgId).is('dati->archivio', null).select('organization_id')
      : await supabase.from('inox_listino').upsert({ organization_id: orgId, dati: { ...listino, archivio: true }, updated_at: ora },
          { onConflict: 'organization_id', ignoreDuplicates: true }).select('organization_id')
    if (presa.error) throw new Error(presa.error.message)
    if ((presa.data ?? []).length > 0 && bozza.length) {
      const { error: eI } = await supabase.from('inox_articoli').insert(bozza.map(a => ({ ...a, organization_id: orgId })))
      if (eI) {
        // Righe non create: si toglie il segno, cosi' la prossima apertura riprova
        await supabase.from('inox_listino').update({ dati: listino, updated_at: ora }).eq('organization_id', orgId)
        throw new Error(eI.message)
      }
    }
  }
  const righe = await selectAll<Record<string, unknown>>((da, a) =>
    supabase.from('inox_articoli').select(COLONNE_ARTICOLO).eq('organization_id', orgId).order('tipo').order('ordine').order('id').range(da, a))
  return { articoli: await conPrezziCatalogo(supabase, orgId, righe.map(rigaArticolo)), impostazioni }
}

/** Salva solo le impostazioni (€/kg, guarnizione, taglio barre); il resto del listino viene dall'archivio */
export async function salvaImpostazioni(supabase: Client, orgId: string, imp: ImpostazioniInox): Promise<void> {
  const base = listinoIniziale()
  const dati = { ...base, prices: { kg: { ...imp.kg }, gasket: imp.gasket, over: {} }, cut: { ...imp.cut }, vetri: {}, acc: [], archivio: true }
  const { error } = await supabase.from('inox_listino')
    .upsert({ organization_id: orgId, dati, updated_at: new Date().toISOString() }, { onConflict: 'organization_id' })
  if (error) throw new Error(error.message)
}

/** Il primo riempimento dell'archivio lo fa solo chi puo' scrivere in Rilievi e progettazione */
export async function puoScrivereRilievo(): Promise<boolean> {
  const { permessi } = await getMyPermissions()
  return permessi.rilievo === 'scrittura'
}
