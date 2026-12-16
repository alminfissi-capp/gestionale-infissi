'use server'

// Archivio inox (profili, accessori, vetri) collegato al catalogo ESP.
// Spec: docs/superpowers/specs/2026-12-13-archivio-inox-esp-design.md
// Prezzi letti solo con getPrezzoLive del Magazzino; il catalogo ESP qui si legge e basta.
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { intervalloPagina } from '@/lib/paginazione'
import { prossimoOrdine } from '@/lib/inox/campi'
import { codiceDelMateriale, filtroRicercaEsp, leggiTubolare, prezzoEspValido, proposteTubi, validaNuovoCodice, type UnitaNuovoCodice } from '@/lib/inox/esp'
import { COLONNE_ARTICOLO, caricaArchivio, conPrezziCatalogo, puoScrivereRilievo, rigaArticolo, salvaImpostazioni } from '@/lib/inox/archivio-db'
import { collegabileAProfilo, descrizioneProfilo, collegabileAVetro, idEdilsider, urlFotoMagazzino, type ImpostazioniInox } from '@/lib/inox/archivio'
import { getPrezzoLive } from '@/actions/magazzino'
import { eFinitura, FINITURE, materialeDi, misureDi, nomeFinitura, nomeMateriale, type Materiale } from '@/lib/inox/finiture'
import { InoxEngine as E, type Finitura, type ModoAccessorio } from '@/lib/inox/motore'
import type { ArticoloInox, TipoArticoloInox } from '@/types/inox'

type Esito<T = { ok: true }> = Promise<T | { errore: string }>
const messaggio = (e: unknown, riserva: string) => (e instanceof Error ? e.message : riserva)
const controlla = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
const MODI: ModoAccessorio[] = ['v', 'a', 'p', 'd', 'f']
const numeroONull = (v: unknown, nonNegativo = true): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || (nonNegativo && n < 0)) throw new Error('Numero non valido')
  return n
}

export interface RigaCatalogoEsp {
  codice: string; descrizione: string; um: string | null; reparto: number | null; immagine_url: string | null
  fornitore_principale_id: string | null; prezzo_acquisto: number | null; lunghezza_default: number | null; foto_url: string | null
}
const COLONNE_CATALOGO = 'codice, descrizione, um, reparto, immagine_url, fornitore_principale_id, prezzo_acquisto, lunghezza_default, foto_url'
const rigaCat = (r: Record<string, unknown>): RigaCatalogoEsp => ({
  ...(r as unknown as RigaCatalogoEsp),
  prezzo_acquisto: r.prezzo_acquisto === null || r.prezzo_acquisto === undefined ? null : Number(r.prezzo_acquisto),
  lunghezza_default: r.lunghezza_default === null || r.lunghezza_default === undefined ? null : Number(r.lunghezza_default),
  foto_url: urlFotoMagazzino((r.foto_url as string | null) ?? null, process.env.NEXT_PUBLIC_SUPABASE_URL),
})
type Fornitore = { id: string; nome: string }
async function leggiFornitori(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<Fornitore[]> {
  const { data, error } = await supabase.from('fornitori').select('id, nome').eq('organization_id', orgId).order('nome')
  controlla(error)
  return (data ?? []) as Fornitore[]
}

export async function getArchivioInox(): Esito<{ articoli: ArticoloInox[]; impostazioni: ImpostazioniInox }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    return await caricaArchivio(supabase, await getOrgId(), await puoScrivereRilievo())
  } catch (e) {
    return { errore: messaggio(e, 'Archivio inox non disponibile') }
  }
}

export async function salvaImpostazioniInox(imp: ImpostazioniInox): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const pulite: ImpostazioniInox = {
      kg: Object.fromEntries(FINITURE.map(f => [f, numeroONull(imp.kg[f]) ?? 0])) as Record<Finitura, number>,
      gasket: numeroONull(imp.gasket) ?? 0,
      cut: {
        bar: numeroONull(imp.cut.bar) ?? 6000, kerf: numeroONull(imp.cut.kerf) ?? 0, trim: numeroONull(imp.cut.trim) ?? 0,
        rem: numeroONull(imp.cut.rem) ?? 0, full: numeroONull(imp.cut.full) ?? 0,
      },
    }
    const supabase = await createClient()
    await salvaImpostazioni(supabase, await getOrgId(), pulite)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Impostazioni non salvate') }
  }
}

async function leggiArticolo(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, id: string): Promise<ArticoloInox> {
  const { data, error } = await supabase.from('inox_articoli').select(COLONNE_ARTICOLO).eq('organization_id', orgId).eq('id', id).single()
  controlla(error)
  const [a] = await conPrezziCatalogo(supabase, orgId, [rigaArticolo(data as Record<string, unknown>)])
  return a
}

async function rigaCatalogo(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, codice: string): Promise<RigaCatalogoEsp | null> {
  const { data, error } = await supabase.from('catalogo_articoli').select(COLONNE_CATALOGO)
    .eq('organization_id', orgId).eq('codice', codice).limit(1).maybeSingle()
  controlla(error)
  return data ? rigaCat(data as Record<string, unknown>) : null
}

async function prossimo(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, tipo: TipoArticoloInox): Promise<number> {
  const { data, error } = await supabase.from('inox_articoli').select('ordine').eq('organization_id', orgId).eq('tipo', tipo)
    .order('ordine', { ascending: false }).limit(1)
  controlla(error)
  return prossimoOrdine((data ?? []).map(r => Number(r.ordine)))
}

/** Profilo (tubo del motore + finitura), accessorio o vetro scritti a mano; codiceEsp collega subito al catalogo */
export async function aggiungiArticoloInox(a: {
  tipo: TipoArticoloInox; tubo?: string; finitura?: Finitura; descrizione?: string; codiceEsp?: string
}): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    if (!['profilo', 'accessorio', 'vetro'].includes(a.tipo)) throw new Error('Tipo non valido')
    if (a.tipo === 'profilo' && (!a.tubo || !(a.tubo in E.CAT) || !eFinitura(a.finitura))) {
      throw new Error('Scegli tubo e finitura')
    }
    if (a.tipo === 'profilo' && materialeDi(a.finitura!) === 'ferro' && !misureDi('ferro').includes(a.tubo!)) {
      throw new Error('Per il ferro si usano spessori 1,5 - 2 - 3 mm')
    }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const riga: Record<string, unknown> = {
      organization_id: orgId, tipo: a.tipo, descrizione: (a.descrizione ?? '').trim(), ordine: await prossimo(supabase, orgId, a.tipo),
      ...(a.tipo === 'profilo' ? { tubo: a.tubo, finitura: a.finitura } : {}),
      ...(a.tipo === 'accessorio' ? { q: 1, m: 'v' } : {}),
    }
    if (a.tipo === 'profilo' && !riga.descrizione) riga.descrizione = descrizioneProfilo(a.tubo!, a.finitura!)
    const { data, error } = await supabase.from('inox_articoli').insert(riga).select('id').single()
    if (error && /duplicate key/i.test(error.message)) throw new Error('Questo tubo con questa finitura è già in archivio')
    controlla(error)
    const id = (data as { id: string }).id
    if (a.codiceEsp) {
      const esito = await collegaCodiceInox(id, a.codiceEsp)
      if ('errore' in esito) {
        // Niente riga vuota lasciata indietro
        await supabase.from('inox_articoli').delete().eq('organization_id', orgId).eq('id', id)
        throw new Error(esito.errore)
      }
      return esito
    }
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Articolo non aggiunto') }
  }
}

/** Solo i campi scritti a mano; prezzo ESP, codice e stato si cambiano con le action dedicate */
export async function modificaArticoloInox(id: string, campi: Partial<Pick<ArticoloInox, 'codice' | 'descrizione' | 'costo_manuale' | 'spessore' | 'q' | 'm'>>): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const riga: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if ('codice' in campi) riga.codice = (campi.codice ?? '').trim() || null
    if ('descrizione' in campi) riga.descrizione = (campi.descrizione ?? '').trim()
    if ('costo_manuale' in campi) riga.costo_manuale = numeroONull(campi.costo_manuale)
    if ('spessore' in campi) riga.spessore = numeroONull(campi.spessore)
    if ('q' in campi) riga.q = numeroONull(campi.q)
    if ('m' in campi) {
      if (campi.m !== null && campi.m !== undefined && !MODI.includes(campi.m)) throw new Error('"Per" non valido')
      riga.m = campi.m ?? null
    }
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { error } = await supabase.from('inox_articoli').update(riga).eq('organization_id', orgId).eq('id', id)
    controlla(error)
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Articolo non salvato') }
  }
}

export async function eliminaArticoloInox(id: string): Esito {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('inox_articoli').delete().eq('organization_id', await getOrgId()).eq('id', id)
    controlla(error)
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Articolo non eliminato') }
  }
}

/** Aggiunge, da confermare, un codice ESP per ogni tubo del motore trovato tra i tubolari inox e non ancora in archivio */
export async function proponiCodiciEsp(materiale: Materiale = 'inox'): Esito<{ aggiunte: number }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const [catalogo, esistenti] = await Promise.all([
      selectAll<{ codice: string; descrizione: string; reparto: number | null; um: string | null; immagine_url: string | null }>((da, a) =>
        supabase.from('catalogo_articoli').select('codice, descrizione, reparto, um, immagine_url')
          .eq('organization_id', orgId).eq('reparto', materiale === 'ferro' ? 2 : 5).ilike('descrizione', 'TUBOLARE%').order('codice').range(da, a)),
      selectAll<{ id: string; tubo: string | null; finitura: Finitura | null; codice_esp: string | null; fornitore_id: string | null }>((da, a) =>
        supabase.from('inox_articoli').select('id, tubo, finitura, codice_esp, fornitore_id').eq('organization_id', orgId).eq('tipo', 'profilo').order('id').range(da, a)),
    ])
    const proposte = proposteTubi(catalogo, esistenti, materiale)
    if (!proposte.length) return { aggiunte: 0 }
    const perCodice = new Map(catalogo.map(c => [c.codice, c]))
    const primo = await prossimo(supabase, orgId, 'profilo')
    const datiEsp = (p: (typeof proposte)[number]) => ({
      codice: p.codice, codice_esp: p.codice, reparto_esp: p.reparto, stato_codice: 'proposto', descrizione: p.descrizione,
      immagine_url: perCodice.get(p.codice)?.immagine_url ?? null, um_esp: perCodice.get(p.codice)?.um ?? null,
      lunghezza_barra_mm: p.lunghezzaMm, prezzo_esp: null, prezzo_at: null, prezzo_errore: false,
    })
    // Tubi gia' in archivio senza codice (es. dal listino di prima): si aggiorna la riga; il costo a mano resta fino alla conferma
    for (const p of proposte.filter(x => x.id)) {
      const { error } = await supabase.from('inox_articoli').update({ ...datiEsp(p), updated_at: new Date().toISOString() })
        .eq('organization_id', orgId).eq('id', p.id!).is('codice_esp', null).is('fornitore_id', null)
      controlla(error)
    }
    const nuove = proposte.filter(x => !x.id).map((p, i) => ({
      organization_id: orgId, tipo: 'profilo', tubo: p.tubo, finitura: p.finitura, ...datiEsp(p), ordine: primo + i,
    }))
    if (nuove.length) {
      const { error } = await supabase.from('inox_articoli').insert(nuove)
      if (error && /duplicate key/i.test(error.message)) throw new Error("Proposte già create da un'altra finestra: ricarica la pagina")
      controlla(error)
    }
    return { aggiunte: proposte.length }
  } catch (e) {
    return { errore: messaggio(e, 'Proposte non create') }
  }
}

/**
 * Conferma il codice proposto (il costo scritto a mano, se c'era, lascia il posto al prezzo ESP),
 * oppure lo toglie insieme al prezzo ESP (il tubo torna a peso × €/kg)
 */
export async function confermaCodiceInox(id: string, conferma: boolean): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const riga = conferma
      ? { stato_codice: 'confermato', costo_manuale: null }
      : { codice_esp: null, codice: null, fornitore_id: null, reparto_esp: null, stato_codice: null, um_esp: null, lunghezza_barra_mm: null, prezzo_esp: null, prezzo_at: null, prezzo_errore: false, immagine_url: null }
    let q = supabase.from('inox_articoli').update({ ...riga, updated_at: new Date().toISOString() }).eq('organization_id', orgId).eq('id', id)
    if (conferma) q = q.not('codice_esp', 'is', null)
    const { error } = await q
    controlla(error)
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Codice non aggiornato') }
  }
}


/** Il nome di un vetro e' la sua chiave nei progetti: collegandolo resta quello che c'era */
const nomeDopo = (prima: ArticoloInox, c: RigaCatalogoEsp) => (prima.tipo === 'vetro' && prima.descrizione.trim() ? prima.descrizione : c.descrizione)

/** Collega un codice scelto a mano dal catalogo: confermato subito, prezzo da rileggere (il costo a mano lascia il posto a ESP) */
export async function collegaCodiceInox(id: string, codice: string): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const c = await rigaCatalogo(supabase, orgId, codice.trim())
    if (!c) throw new Error('Codice non trovato nel catalogo ESP')
    const prima = await leggiArticolo(supabase, orgId, id)
    if (prima.tipo === 'profilo' && !collegabileAProfilo(c.um)) {
      throw new Error(`${c.codice} è venduto a ${c.um ?? 'unità sconosciuta'}: a un profilo serve un codice a barra o a metro`)
    }
    if (prima.tipo === 'profilo' && prima.finitura && !codiceDelMateriale(c.descrizione, prima.finitura)) {
      throw new Error(`${c.codice} è un tubo di un altro materiale: a un profilo ${nomeFinitura(prima.finitura)} serve un tubo ${nomeMateriale(materialeDi(prima.finitura))}`)
    }
    if (prima.tipo === 'vetro' && !collegabileAVetro(c.um)) {
      throw new Error(`${c.codice} è venduto a ${c.um ?? 'unità sconosciuta'}: a un vetro serve un codice venduto a m²`)
    }
    const edilsider = idEdilsider(await leggiFornitori(supabase, orgId))
    if (c.fornitore_principale_id && c.fornitore_principale_id !== edilsider) {
      // Altro fornitore: solo il collegamento, il prezzo resta nel Magazzino
      const { error } = await supabase.from('inox_articoli').update({
        codice: c.codice, fornitore_id: c.fornitore_principale_id, descrizione: nomeDopo(prima, c), costo_manuale: null,
        immagine_url: c.foto_url ?? c.immagine_url, codice_esp: null, reparto_esp: null, stato_codice: null, um_esp: null,
        lunghezza_barra_mm: c.lunghezza_default ?? leggiTubolare(c.descrizione)?.lunghezzaMm ?? null,
        prezzo_esp: null, prezzo_at: null, prezzo_errore: false, updated_at: new Date().toISOString(),
      }).eq('organization_id', orgId).eq('id', id)
      controlla(error)
      return { articolo: await leggiArticolo(supabase, orgId, id) }
    }
    const { error } = await supabase.from('inox_articoli').update({
      codice: c.codice, codice_esp: c.codice, fornitore_id: null, reparto_esp: c.reparto, stato_codice: 'confermato', descrizione: nomeDopo(prima, c), costo_manuale: null,
      immagine_url: c.immagine_url, um_esp: c.um, lunghezza_barra_mm: leggiTubolare(c.descrizione)?.lunghezzaMm ?? null,
      prezzo_esp: null, prezzo_at: null, prezzo_errore: false, updated_at: new Date().toISOString(),
    }).eq('organization_id', orgId).eq('id', id)
    controlla(error)
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Codice non collegato') }
  }
}

/** Rilegge il prezzo ESP di un articolo; se ESP non risponde tiene il prezzo di prima e segna l'errore */
export async function aggiornaPrezzoArticoloInox(id: string): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const a = await leggiArticolo(supabase, orgId, id)
    if (!a.codice_esp) throw new Error('Articolo senza codice ESP')
    let prezzo: Awaited<ReturnType<typeof getPrezzoLive>> = null
    try { prezzo = await getPrezzoLive(a.codice_esp, a.reparto_esp) } catch { prezzo = null }
    const ora = new Date().toISOString()
    // Cache scaduta rimandata perche' ESP non risponde = non aggiornato (si tiene il prezzo di prima)
    const buono = prezzoEspValido(prezzo, Date.now())
    const c = buono ? await rigaCatalogo(supabase, orgId, a.codice_esp) : null
    const riga = buono
      ? {
          prezzo_esp: prezzo!.prezzo, prezzo_at: prezzo!.fetched_at, prezzo_errore: false, updated_at: ora,
          ...(c ? { immagine_url: c.immagine_url, um_esp: c.um, reparto_esp: c.reparto } : {}),
        }
      : { prezzo_errore: true, updated_at: ora }
    const { error } = await supabase.from('inox_articoli').update(riga).eq('organization_id', orgId).eq('id', id)
    controlla(error)
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Prezzo non aggiornato') }
  }
}

/** Fornitori per la finestra di collegamento: Edilsider (prezzi dal lettore ESP) per primo */
export async function fornitoriInox(): Esito<{ fornitori: Fornitore[]; edilsider: string | null }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const fornitori = await leggiFornitori(supabase, await getOrgId())
    const edilsider = idEdilsider(fornitori)
    return { fornitori: [...fornitori].sort((a, b) => Number(b.id === edilsider) - Number(a.id === edilsider)), edilsider }
  } catch (e) {
    return { errore: messaggio(e, 'Fornitori non disponibili') }
  }
}

/** Articoli del Magazzino di un fornitore; per Edilsider (46.000 articoli) serve il testo, per gli altri anche l'elenco intero */
export async function cercaCatalogoInox(fornitoreId: string, testo: string, pagina: number): Esito<{ righe: RigaCatalogoEsp[]; totale: number }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const filtro = filtroRicercaEsp(testo)
    const edilsider = idEdilsider(await leggiFornitori(supabase, orgId))
    if (!filtro && fornitoreId === edilsider) return { righe: [], totale: 0 }
    const [inizio, fine] = intervalloPagina(pagina)
    let q = supabase.from('catalogo_articoli').select(COLONNE_CATALOGO, { count: 'exact' })
      .eq('organization_id', orgId).eq('fornitore_principale_id', fornitoreId)
    if (filtro) q = q.or(filtro)
    const { data, error, count } = await q.order('codice').range(inizio, fine)
    controlla(error)
    return { righe: ((data ?? []) as Record<string, unknown>[]).map(rigaCat), totale: count ?? 0 }
  } catch (e) {
    return { errore: messaggio(e, 'Ricerca non riuscita') }
  }
}

/** Codice nuovo di un altro fornitore: nasce nel catalogo del Magazzino col suo prezzo di acquisto */
export async function nuovoCodiceFornitore(a: {
  fornitoreId: string; codice: string; descrizione: string; um: UnitaNuovoCodice; lunghezzaBarraMm: number | null; prezzo: number | null
}): Esito<{ riga: RigaCatalogoEsp }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const sbagliato = validaNuovoCodice(a)
    if (sbagliato) throw new Error(sbagliato)
    const supabase = await createClient()
    const orgId = await getOrgId()
    const fornitori = await leggiFornitori(supabase, orgId)
    const f = fornitori.find(x => x.id === a.fornitoreId)
    if (!f) throw new Error('Fornitore non trovato')
    if (f.id === idEdilsider(fornitori)) throw new Error('I codici Edilsider arrivano dal catalogo ESP: cercali nella lista')
    const codice = a.codice.trim()
    const esiste = await rigaCatalogo(supabase, orgId, codice)
    if (esiste) {
      const di = fornitori.find(x => x.id === esiste.fornitore_principale_id)?.nome ?? 'nessun fornitore'
      throw new Error(`Il codice ${codice} è già nel Magazzino con il fornitore ${di}`)
    }
    const { error } = await supabase.from('catalogo_articoli').insert({
      organization_id: orgId, codice, descrizione: a.descrizione.trim(), um: a.um, fornitore_principale_id: f.id,
      prezzo_acquisto: a.prezzo, lunghezza_default: a.um === 'BR' ? a.lunghezzaBarraMm : null,
    })
    if (error && /duplicate key/i.test(error.message)) throw new Error(`Il codice ${codice} è già nel Magazzino`)
    controlla(error)
    const riga = await rigaCatalogo(supabase, orgId, codice)
    if (!riga) throw new Error('Articolo non creato')
    return { riga }
  } catch (e) {
    return { errore: messaggio(e, 'Codice non creato') }
  }
}

/** Prezzo di una riga di altro fornitore: si scrive nel Magazzino (unica fonte), non nella riga inox */
export async function prezzoCatalogoInox(id: string, prezzo: number | null): Esito<{ articolo: ArticoloInox }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const p = numeroONull(prezzo)
    const supabase = await createClient()
    const orgId = await getOrgId()
    const a = await leggiArticolo(supabase, orgId, id)
    if (!a.fornitore_id || !a.codice) throw new Error('Articolo non collegato al Magazzino')
    if (a.fuori_catalogo) throw new Error(`${a.codice} non è più nel Magazzino`)
    const { error } = await supabase.from('catalogo_articoli').update({ prezzo_acquisto: p, updated_at: new Date().toISOString() })
      .eq('organization_id', orgId).eq('codice', a.codice)
    controlla(error)
    return { articolo: await leggiArticolo(supabase, orgId, id) }
  } catch (e) {
    return { errore: messaggio(e, 'Prezzo non salvato') }
  }
}
