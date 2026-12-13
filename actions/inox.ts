'use server'

// Vetrine inox in "Rilievi e progettazione": listino, progetti, vetrine, trasferimento.
// Spec: docs/superpowers/specs/2026-12-12-vetrine-inox-design.md
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { intervalloPagina } from '@/lib/paginazione'
import { applicaListino, nuovaVetrina } from '@/lib/inox/listino'
import { listinoDaArchivio, overDaTenere, profiliDisponibili } from '@/lib/inox/archivio'
import { elencoDaSistemare, tubiDaSistemare } from '@/lib/inox/disponibili'
import { caricaArchivio, completaListino, puoScrivereRilievo } from '@/lib/inox/archivio-db'
import { calcolaVetrina, prezzoUnitarioRiga, profiloConPercentuali, tipologiaRiga } from '@/lib/inox/costi'
import { normalizzaProgetto } from '@/lib/inox/normalizza'
import type { Materiale } from '@/lib/inox/finiture'
import { percorsiImmaginiInox, prossimoOrdine } from '@/lib/inox/campi'
import { noteRigaInox } from '@/lib/inox/trasferimento'
import { clienteDelRilievo } from '@/lib/fppro/calcolo/trasferimento'
import { aggiungiRigheRilievoAPreventivo, createPreventivo } from '@/actions/preventivi'
import { InoxEngine as E } from '@/lib/inox/motore'
import sharp from 'sharp'
import type { PreventivoInput } from '@/types/preventivo'
import { nomeCliente } from '@/lib/inox/cliente'
import type { ProfiloCalcolo, PercentualiCalcolo } from '@/lib/fppro/calcolo/tipi'
import type { ConfigInoxRiga, ListinoInox, MinutiFasi, ProgettoInoxRow, VetrinaInoxRow } from '@/types/inox'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'
import type { ProgettoInox } from '@/lib/inox/motore'

type Esito<T = { ok: true }> = Promise<T | { errore: string }>
const messaggio = (e: unknown, riserva: string) => (e instanceof Error ? e.message : riserva)
const controlla = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

/** Listino dell'organizzazione = archivio inox (profili, accessori, vetri) + impostazioni (€/kg, guarnizione, taglio) */
export async function getListinoInox(): Esito<ListinoInox> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const { articoli, impostazioni } = await caricaArchivio(supabase, await getOrgId(), await puoScrivereRilievo())
    return listinoDaArchivio(impostazioni, articoli)
  } catch (e) {
    return { errore: messaggio(e, 'Listino inox non disponibile') }
  }
}

/** Profili dell'archivio usabili in progettazione, come «tubo|finitura» */
export async function getProfiliArchivioInox(): Esito<{ profili: string[] }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const { articoli } = await caricaArchivio(supabase, await getOrgId(), false)
    return { profili: [...profiliDisponibili(articoli)] }
  } catch (e) {
    return { errore: messaggio(e, 'Profili non disponibili') }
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
  profilo ? prezzoUnitarioRiga(calcolaVetrina(v.progetto, v.minuti, profilo).voce.prezzo.imponibile) * (v.quantita || 1) : 0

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

/** Ricopia i prezzi attuali dell'archivio inox nel progetto e li riapplica a ogni vetrina */
export async function aggiornaPrezziDalListino(id: string): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const listino = await getListinoInox()
    if ('errore' in listino) return listino
    const ora = new Date().toISOString()
    const { data: prog, error: eP } = await supabase.from('inox_progetti').select('listino').eq('organization_id', orgId).eq('id', id).single()
    controlla(eP)
    const vecchio = completaListino((prog as { listino: Partial<ListinoInox> }).listino)
    const { data: vetrine, error: eV } = await supabase.from('inox_vetrine').select('id, progetto').eq('organization_id', orgId).eq('progetto_id', id)
    controlla(eV)
    // Prima si calcolano tutte (un JSON rotto ferma tutto prima di scrivere), poi le vetrine,
    // per ultimo il listino del progetto: se una scrittura fallisce, il progetto dice ancora "vecchio".
    // I €/m venuti dal listino di prima si tolgono (un tubo tolto dall'archivio torna a €/kg); restano quelli scritti nella vetrina
    const nuove = (vetrine ?? []).map(v => {
      const p = v.progetto as ProgettoInox
      const tenuti = overDaTenere(vecchio.prices.over, listino.prices.over, p.prices?.over ?? {})
      return { id: v.id as string, progetto: applicaListino({ ...p, prices: { ...p.prices, over: tenuti } }, listino) }
    })
    for (const v of nuove) {
      const { error: eU } = await supabase.from('inox_vetrine').update({ progetto: v.progetto, updated_at: ora })
        .eq('organization_id', orgId).eq('id', v.id)
      controlla(eU)
    }
    const { error } = await supabase.from('inox_progetti').update({ listino, updated_at: ora }).eq('organization_id', orgId).eq('id', id)
    controlla(error)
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

export async function creaVetrina(progettoId: string, materiale: Materiale = 'inox'): Esito<{ id: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: p, error } = await supabase.from('inox_progetti').select('nome, cliente_snapshot, listino').eq('organization_id', orgId).eq('id', progettoId).maybeSingle()
    controlla(error)
    if (!p) return { errore: 'Progetto non trovato' }
    const n = await ordineSuccessivo(supabase, orgId, progettoId)
    if (materiale !== 'inox' && materiale !== 'ferro') return { errore: 'Materiale non valido' }
    const progetto = nuovaVetrina(completaListino(p.listino as Partial<ListinoInox>), `${p.nome as string} – vetrina ${n}`, nomeCliente(p.cliente_snapshot as ClienteSnapshotRilievo), materiale)
    const { data, error: eI } = await supabase.from('inox_vetrine').insert({ organization_id: orgId, progetto_id: progettoId, ordine: n, progetto, minuti: {}, materiale }).select('id').single()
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
    const { data: v, error } = await supabase.from('inox_vetrine').select('progetto_id, posizione, quantita, progetto, minuti, ordine, materiale').eq('organization_id', orgId).eq('id', id).maybeSingle()
    controlla(error)
    if (!v) return { errore: 'Vetrina non trovata' }
    const ordine = await ordineSuccessivo(supabase, orgId, v.progetto_id as string)
    const { data, error: eI } = await supabase.from('inox_vetrine').insert({ ...v, organization_id: orgId, ordine, posizione: v.posizione ? `${v.posizione} (copia)` : '' }).select('id').single()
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

/** materiale si cambia solo insieme al progetto (i tubi gia' portati alla nuova finitura) */
export async function salvaVetrina(id: string, campi: Partial<{ progetto: ProgettoInox; minuti: Partial<MinutiFasi>; posizione: string; quantita: number; materiale: Materiale }>): Esito<{ updated_at: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    if (campi.quantita !== undefined && !(Number.isInteger(campi.quantita) && campi.quantita > 0)) return { errore: 'La quantità deve essere almeno 1' }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const updated_at = new Date().toISOString()
    if (campi.materiale !== undefined && ((campi.materiale !== 'inox' && campi.materiale !== 'ferro') || campi.progetto === undefined)) return { errore: 'Materiale non valido' }
    let materiale = campi.materiale
    if (campi.progetto !== undefined && materiale === undefined) {
      const { data: riga, error: eM } = await supabase.from('inox_vetrine').select('materiale').eq('organization_id', orgId).eq('id', id).maybeSingle()
      controlla(eM)
      materiale = ((riga?.materiale as Materiale | undefined) ?? 'inox')
    }
    const pulito = campi.progetto === undefined ? campi : { ...campi, progetto: normalizzaProgetto(campi.progetto, materiale) }
    const { data, error } = await supabase.from('inox_vetrine').update({ ...pulito, updated_at }).eq('organization_id', orgId).eq('id', id).select('progetto_id').maybeSingle()
    controlla(error)
    if (!data) return { errore: 'Vetrina non trovata' }
    await toccaProgetto(supabase, orgId, data.progetto_id as string)
    return { updated_at }
  } catch (e) {
    return { errore: messaggio(e, 'Vetrina non salvata') }
  }
}

/** Ordine della prossima vetrina del progetto: dopo la piu' alta (mai doppioni dopo eliminazioni) */
async function ordineSuccessivo(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, progettoId: string): Promise<number> {
  const { data, error } = await supabase.from('inox_vetrine').select('ordine').eq('organization_id', orgId).eq('progetto_id', progettoId)
  controlla(error)
  return prossimoOrdine((data ?? []).map(r => Number(r.ordine) || 0))
}

/* ---------------- trasferimento in Preventivi ---------------- */

/** Preventivi che contengono gia' righe di questo progetto inox (per la finestra del trasferimento) */
export async function getPreventiviConProgettoInox(progettoId: string): Esito<{ preventivi: string[] }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const righe = await selectAll<{ preventivo_id: string }>((x, y) => supabase.from('articoli_preventivo').select('preventivo_id')
      .eq('organization_id', orgId).eq('config_inox->>progettoId', progettoId).order('id').range(x, y))
    return { preventivi: [...new Set(righe.map(r => r.preventivo_id))] }
  } catch (e) {
    return { errore: messaggio(e, 'Preventivi non disponibili') }
  }
}

/**
 * Ogni vetrina diventa una riga 'libera' del preventivo: disegno frontale, descrizione con schema
 * e misure, note (posizione, vetri, tubolare, accessori), prezzo = imponibile ricalcolato QUI sul
 * server (mai quello del browser), costi materiali/lavoro e config_inox per il Report interno.
 * Senza destinazione crea un preventivo nuovo; con destinazione aggiunge (o sostituisce le righe
 * gia' venute da questo progetto) come il trasferimento dei rilievi.
 */
export async function trasferisciInoxInPreventivi(
  progettoId: string,
  destinazione?: { preventivoId: string; sostituisci: boolean },
): Esito<{ preventivoId: string; giaTrasferito: boolean }> {
  await requireAccesso('rilievo')
  await requireAccesso('preventivi', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const dati = await getProgettoInox(progettoId)
    if ('errore' in dati) return dati
    const { progetto, vetrine } = dati
    if (vetrine.length === 0) return { errore: 'Aggiungi almeno una vetrina' }
    if (progetto.config_prev_fp_id === null) return { errore: 'Scegli il profilo di calcolo del progetto' }
    const base = (await profiliPer(supabase, orgId, [progetto.config_prev_fp_id])).get(progetto.config_prev_fp_id)
    if (!base) return { errore: 'Profilo di calcolo non trovato: sincronizza FP PRO' }
    const profilo = profiloConPercentuali(base, progetto.percentuali)

    // Niente preventivi con tubi che non si trovano o a 0 € (scelta dell'utente, spec 2026-12-13 materiali)
    const { articoli: archivio } = await caricaArchivio(supabase, orgId, false)
    const disponibili = profiliDisponibili(archivio)
    const problemi = vetrine.map((v, i) => ({ v, i, t: tubiDaSistemare(E.migrate(v.progetto), disponibili) })).filter(x => x.t.length)
    if (problemi.length) {
      return { errore: problemi.map(x => `Vetrina «${x.v.posizione || `n. ${x.i + 1}`}»: sistema ${elencoDaSistemare(x.t)}`).join(' · ') }
    }

    const { data: gia } = await supabase.from('articoli_preventivo').select('preventivo_id')
      .eq('organization_id', orgId).eq('config_inox->>progettoId', progettoId).limit(1)
    const giaTrasferito = (gia ?? []).length > 0

    const cliente = nomeCliente(progetto.cliente_snapshot)
    const disegnoPng = async (p: ProgettoInox): Promise<string | null> => {
      try {
        const png = await sharp(Buffer.from(E.svg.front(p, { print: 1 }))).flatten({ background: '#ffffff' }).png().toBuffer()
        const percorso = `${orgId}/inox/${crypto.randomUUID()}.png`
        const { error } = await supabase.storage.from('preventivi-allegati').upload(percorso, png, { contentType: 'image/png' })
        if (error) throw new Error(error.message)
        return supabase.storage.from('preventivi-allegati').getPublicUrl(percorso).data.publicUrl
      } catch (e) {
        // Il disegno e' un di piu': la riga si crea comunque.
        console.warn('[trasferisciInoxInPreventivi] disegno non creato:', messaggio(e, ''))
        return null
      }
    }

    const articoli: PreventivoInput['articoli'] = []
    for (const v of vetrine) {
      const p = E.migrate(v.progetto)
      p.cliente = cliente
      const { voce } = calcolaVetrina(p, v.minuti, profilo)
      const pu = prezzoUnitarioRiga(voce.prezzo.imponibile)
      const config: ConfigInoxRiga = { progettoId, vetrinaId: v.id, progetto: p, minuti: v.minuti, calcolo: voce }
      articoli.push({
        tipo: 'libera', listino_id: null, listino_libero_id: null, prodotto_id: null, accessori_selezionati: null,
        accessori_griglia: null, tipologia: tipologiaRiga(p, v.materiale ?? 'inox'), categoria_nome: null,
        larghezza_mm: null, altezza_mm: null, larghezza_listino_mm: null, altezza_listino_mm: null, misura_arrotondata: false,
        finitura_nome: null, finitura_aumento: 0, finitura_aumento_euro: 0, note: noteRigaInox(p, v.posizione) || null,
        immagine_url: await disegnoPng(p), quantita: v.quantita, prezzo_base: null, prezzo_unitario: pu,
        sconto_articolo: 0, prezzo_totale_riga: pu * v.quantita,
        costo_acquisto_unitario: Math.round(voce.materiali * 100) / 100,
        costo_posa: Math.round(voce.prezzo.costoLavoro * 100) / 100,
        aliquota_iva: null, ordine: 0, bypass_calcolo: false, costo_prodotto_bypass: null, modalita_prezzo_bypass: null,
        percentuale_utile_bypass: null, omaggio: false,
        config_inox: config as unknown as Record<string, unknown>,
      })
    }

    if (destinazione) {
      // Disegni delle righe che "sostituisci" toglie: si cancellano dopo, a righe nuove gia' salvate
      let vecchieImmagini: string[] = []
      if (destinazione.sostituisci) {
        const { data: vecchie } = await supabase.from('articoli_preventivo').select('immagine_url')
          .eq('organization_id', orgId).eq('preventivo_id', destinazione.preventivoId).eq('config_inox->>progettoId', progettoId)
        vecchieImmagini = percorsiImmaginiInox((vecchie ?? []).map(r => r.immagine_url as string | null), orgId)
      }
      await aggiungiRigheRilievoAPreventivo(destinazione.preventivoId, articoli, destinazione.sostituisci ? { progettoInoxId: progettoId } : null)
      if (vecchieImmagini.length) {
        const { error: eS } = await supabase.storage.from('preventivi-allegati').remove(vecchieImmagini)
        if (eS) console.warn('[trasferisciInoxInPreventivi] disegni vecchi non cancellati:', eS.message)
      }
      return { preventivoId: destinazione.preventivoId, giaTrasferito }
    }

    // Cliente: quello del preventivo gia' fatto da questo progetto, poi l'anagrafica (come i rilievi)
    let clienteId: string | null = null
    if (giaTrasferito) {
      const { data: prev } = await supabase.from('preventivi').select('cliente_id').eq('organization_id', orgId)
        .eq('id', (gia ?? [])[0].preventivo_id as string).maybeSingle()
      clienteId = (prev?.cliente_id as string | null) ?? null
    }
    const snap = progetto.cliente_snapshot
    if (!clienteId) {
      const clienti = await selectAll<{ id: string; tipo: 'privato' | 'azienda' | null; ragione_sociale: string | null; nome: string | null; cognome: string | null; telefono: string | null }>((a, b) =>
        supabase.from('clienti').select('id, tipo, ragione_sociale, nome, cognome, telefono').eq('organization_id', orgId).order('id').range(a, b))
      clienteId = clienteDelRilievo(snap, clienti)
    }
    const clienteSnapshot = { ...snap, cf_piva: snap.cf_piva ?? null }
    delete clienteSnapshot.clienteId
    const { id } = await createPreventivo({
      clienteId, clienteSnapshot, numero: '', articoli, scontoGlobale: 0, scontoImportoFisso: null, mostraSconto: false, note: '',
    })
    return { preventivoId: id, giaTrasferito }
  } catch (e) {
    return { errore: messaggio(e, 'Trasferimento non riuscito') }
  }
}
