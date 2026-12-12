'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { getOrgId } from '@/lib/auth'
import {
  calcolaSpeseTrasportoPezzi,
  calcolaTotalePezzi,
  calcolaCostoAcquistoUnitario,
  calcolaAccessorioGriglia,
} from '@/lib/pricing'
import { calcolaTotaliConProvvigione, fattoreProvvigione, togliProvvigione, applicaProvvigione } from '@/lib/provvigione'
import { generaNumeroPreventivo } from '@/lib/numerazione'
import { righeDaSostituire, type SostituisciRighe } from '@/lib/inox/trasferimento'
import { clienteSchema } from '@/lib/validations/clienteSchema'
import type {
  Preventivo,
  PreventivoCompleto,
  PreventivoInput,
  ArticoloPreventivoRow,
} from '@/types/preventivo'

type RegolaCategoria = {
  categoriaId: string
  unitario: number
  minimo: number
  minPezzi: number
  scontoFornitore: number
}

/** Recupera le regole di trasporto (e sconto fornitore) per un set di listino_id (griglia) */
async function getRegoleTrasporto(
  listinoIds: string[]
): Promise<Map<string, RegolaCategoria>> {
  if (listinoIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data } = await supabase
    .from('listini')
    .select('id, categoria_id, categorie_listini!inner(trasporto_costo_unitario, trasporto_costo_minimo, trasporto_minimo_pezzi, sconto_fornitore)')
    .in('id', listinoIds)

  const result = new Map<string, RegolaCategoria>()
  for (const l of data ?? []) {
    const cat = l.categorie_listini as unknown as {
      trasporto_costo_unitario: number
      trasporto_costo_minimo: number
      trasporto_minimo_pezzi: number
      sconto_fornitore: number
    }
    result.set(l.id, {
      categoriaId: l.categoria_id,
      unitario: cat.trasporto_costo_unitario,
      minimo: cat.trasporto_costo_minimo,
      minPezzi: cat.trasporto_minimo_pezzi,
      scontoFornitore: cat.sconto_fornitore ?? 0,
    })
  }
  return result
}

/** Recupera le regole di trasporto per un set di listino_libero_id (catalogo) */
async function getRegoleTrasportoLiberi(
  listinoLiberoIds: string[]
): Promise<Map<string, RegolaCategoria>> {
  if (listinoLiberoIds.length === 0) return new Map()

  const supabase = await createClient()
  const { data } = await supabase
    .from('listini_liberi')
    .select('id, categoria_id, categorie_listini!inner(trasporto_costo_unitario, trasporto_costo_minimo, trasporto_minimo_pezzi, sconto_fornitore)')
    .in('id', listinoLiberoIds)

  const result = new Map<string, RegolaCategoria>()
  for (const l of data ?? []) {
    const cat = l.categorie_listini as unknown as {
      trasporto_costo_unitario: number
      trasporto_costo_minimo: number
      trasporto_minimo_pezzi: number
      sconto_fornitore: number
    }
    result.set(l.id, {
      categoriaId: l.categoria_id,
      unitario: cat.trasporto_costo_unitario,
      minimo: cat.trasporto_costo_minimo,
      minPezzi: cat.trasporto_minimo_pezzi,
      scontoFornitore: cat.sconto_fornitore ?? 0,
    })
  }
  return result
}

/** Recupera prezzo_acquisto per un set di prodotto_id (listino libero) */
async function getPrezzoAcquistoProdotti(
  prodottoIds: string[]
): Promise<Map<string, number>> {
  if (prodottoIds.length === 0) return new Map()
  const supabase = await createClient()
  const { data } = await supabase
    .from('prodotti_listino')
    .select('id, prezzo_acquisto')
    .in('id', prodottoIds)
  const result = new Map<string, number>()
  for (const p of data ?? []) {
    result.set(p.id, p.prezzo_acquisto ?? 0)
  }
  return result
}

/** Calcola spese trasporto totali raggruppando per categoria (griglia + catalogo) */
function calcolaSpeseTrasportoInput(
  articoli: PreventivoInput['articoli'],
  regole: Map<string, RegolaCategoria>,
  regoleLiberi: Map<string, RegolaCategoria>
): number {
  const pezziPerCat = new Map<string, { pezzi: number; regola: RegolaCategoria }>()
  for (const articolo of articoli) {
    let regola: RegolaCategoria | undefined
    if (articolo.listino_id) {
      regola = regole.get(articolo.listino_id)
    } else if (articolo.listino_libero_id) {
      regola = regoleLiberi.get(articolo.listino_libero_id)
    }
    if (!regola) continue
    const existing = pezziPerCat.get(regola.categoriaId)
    if (existing) {
      existing.pezzi += articolo.quantita
    } else {
      pezziPerCat.set(regola.categoriaId, { pezzi: articolo.quantita, regola })
    }
  }

  let totale = 0
  for (const { pezzi, regola } of pezziPerCat.values()) {
    totale += calcolaSpeseTrasportoPezzi(pezzi, regola.unitario, regola.minimo, regola.minPezzi)
  }
  return totale
}

type ArticoloConListino = {
  listino_id?: string | null
  listino_libero_id?: string | null
  quantita: number
  prezzo_totale_riga: number
}

/**
 * Calcola la quota di trasporto per ogni articolo, spalmando il costo della categoria
 * solo sugli articoli appartenenti a quella categoria (proporzionalmente al valore).
 * Restituisce un array parallelo agli articoli con la quota di trasporto per ciascuno.
 */
function calcolaQuoteTrasportoPerArticolo(
  articoli: ArticoloConListino[],
  regole: Map<string, RegolaCategoria>,
  regoleLiberi: Map<string, RegolaCategoria>
): number[] {
  const perCat = new Map<string, { pezzi: number; subtotaleCat: number; regola: RegolaCategoria; indices: number[] }>()

  for (let i = 0; i < articoli.length; i++) {
    const articolo = articoli[i]
    let regola: RegolaCategoria | undefined
    if (articolo.listino_id) regola = regole.get(articolo.listino_id)
    else if (articolo.listino_libero_id) regola = regoleLiberi.get(articolo.listino_libero_id)
    if (!regola) continue

    const existing = perCat.get(regola.categoriaId)
    if (existing) {
      existing.pezzi += articolo.quantita
      existing.subtotaleCat += articolo.prezzo_totale_riga
      existing.indices.push(i)
    } else {
      perCat.set(regola.categoriaId, {
        pezzi: articolo.quantita,
        subtotaleCat: articolo.prezzo_totale_riga,
        regola,
        indices: [i],
      })
    }
  }

  const quote = new Array<number>(articoli.length).fill(0)
  for (const { pezzi, subtotaleCat, regola, indices } of perCat.values()) {
    const trasportoCat = calcolaSpeseTrasportoPezzi(pezzi, regola.unitario, regola.minimo, regola.minPezzi)
    if (trasportoCat === 0 || subtotaleCat === 0) continue
    for (const i of indices) {
      quote[i] = trasportoCat * (articoli[i].prezzo_totale_riga / subtotaleCat)
    }
  }
  return quote
}

/** Calcola costo_acquisto_unitario per ogni articolo e totale_costi_acquisto */
async function calcolaCostiAcquistoInput(
  articoli: PreventivoInput['articoli'],
  regole: Map<string, RegolaCategoria>
): Promise<{ articoliConCosto: (PreventivoInput['articoli'][number] & { costo_acquisto_unitario: number })[]; totaleCostiAcquisto: number }> {
  const prodottoIds = [...new Set(
    articoli.map((a) => a.prodotto_id).filter((id): id is string => !!id)
  )]
  const prezziAcquistoProdotti = await getPrezzoAcquistoProdotti(prodottoIds)

  // Valida che tutti i prodotto_id esistano ancora in DB (il listino potrebbe essere stato aggiornato)
  for (const a of articoli) {
    if (a.tipo === 'listino_libero' && a.prodotto_id && !prezziAcquistoProdotti.has(a.prodotto_id)) {
      throw new Error(
        'Uno o più prodotti del catalogo sono stati aggiornati nel listino. Torna alla lista preventivi, riapri questo preventivo in modifica e riseleziona gli articoli interessati.'
      )
    }
  }

  let totaleCostiAcquisto = 0
  const articoliConCosto = articoli.map((a) => {
    let costoUnitario = 0
    if (a.tipo === 'listino' && a.listino_id && a.prezzo_base != null) {
      const regola = regole.get(a.listino_id)
      const costoBase = calcolaCostoAcquistoUnitario(a.prezzo_base, regola?.scontoFornitore ?? 0)
      const costoAccessori = (a.accessori_griglia ?? []).reduce(
        (sum, acc) => sum + calcolaAccessorioGriglia(
          { ...acc, prezzo: acc.prezzo_acquisto },
          a.larghezza_mm ?? 0,
          a.altezza_mm ?? 0,
          a.prezzo_base!
        ), 0
      )
      costoUnitario = costoBase + costoAccessori
    } else if (a.tipo === 'listino_libero' && a.prodotto_id) {
      const costoProdotto = prezziAcquistoProdotti.get(a.prodotto_id) ?? 0
      const costoAccessori = (a.accessori_selezionati ?? []).reduce(
        (sum, acc) => sum + (acc.prezzo_acquisto ?? 0) * acc.qty, 0
      )
      costoUnitario = costoProdotto + costoAccessori
    } else {
      // libera, scorrevole, su_misura: costo già calcolato nel form
      costoUnitario = a.costo_acquisto_unitario ?? 0
    }
    totaleCostiAcquisto += costoUnitario * a.quantita
    return { ...a, costo_acquisto_unitario: costoUnitario }
  })

  return { articoliConCosto, totaleCostiAcquisto }
}

export async function getPreventivi(): Promise<Preventivo[]> {
  const supabase = await createClient()

  // Legge i giorni di validità dalle impostazioni (default 30)
  const { data: settings } = await supabase
    .from('settings')
    .select('giorni_validita_preventivo')
    .maybeSingle()
  const giorniValidita = settings?.giorni_validita_preventivo ?? 30
  const cutoff = new Date(Date.now() - giorniValidita * 86400_000).toISOString()

  // Parallelizza: marca scaduti + fetch lista (l'update si riflette al caricamento successivo)
  const [, { data, error }] = await Promise.all([
    supabase
      .from('preventivi')
      .update({ stato: 'scaduto' })
      .eq('stato', 'inviato')
      .not('condiviso_at', 'is', null)
      .lt('condiviso_at', cutoff),
    supabase
      .from('preventivi')
      .select('*')
      .order('created_at', { ascending: false }),
  ])

  if (error) throw new Error(error.message)
  return data ?? []
}

export async function getPreventivo(id: string): Promise<PreventivoCompleto | null> {
  const supabase = await createClient()
  const [{ data: prev, error: prevErr }, { data: articoli, error: artErr }] =
    await Promise.all([
      supabase.from('preventivi').select('*').eq('id', id).single(),
      supabase
        .from('articoli_preventivo')
        .select('*')
        .eq('preventivo_id', id)
        .order('ordine'),
    ])

  if (prevErr || !prev) return null
  if (artErr) throw new Error(artErr.message)

  const ids: string[] = prev.cataloghi_allegati ?? []
  let cataloghi_allegati_data: { id: string; nome: string; url: string }[] = []
  if (ids.length > 0) {
    const { data: cats } = await supabase
      .from('cataloghi')
      .select('id, nome, storage_path')
      .in('id', ids)
    if (cats) {
      cataloghi_allegati_data = ids
        .map((id) => {
          const cat = cats.find((c) => c.id === id)
          if (!cat) return null
          return {
            id: cat.id,
            nome: cat.nome,
            url: supabase.storage.from('cataloghi-brochure').getPublicUrl(cat.storage_path).data.publicUrl,
          }
        })
        .filter(Boolean) as { id: string; nome: string; url: string }[]
    }
  }

  // Quote trasporto per articolo (per il report interno)
  const listinoIdsForQuote = [...new Set((articoli ?? []).map((a) => a.listino_id).filter((id): id is string => !!id))]
  const listinoLiberoIdsForQuote = [...new Set((articoli ?? []).map((a) => a.listino_libero_id).filter((id): id is string => !!id))]
  const [regoleForQuote, regoleLiberiForQuote] = await Promise.all([
    getRegoleTrasporto(listinoIdsForQuote),
    getRegoleTrasportoLiberi(listinoLiberoIdsForQuote),
  ])
  const quoteTrasporto = calcolaQuoteTrasportoPerArticolo(articoli ?? [], regoleForQuote, regoleLiberiForQuote)
  // Le righe in DB hanno gia' la provvigione, le regole di trasporto no: anche le quote si maggiorano
  const kProvvigione = fattoreProvvigione(prev.provvigione_percentuale ?? 0)
  const articoliConQuota = (articoli ?? []).map((a, i) => ({ ...a, quota_trasporto: (quoteTrasporto[i] ?? 0) * kProvvigione }))

  // Allegati PDF caricati dal dispositivo (bucket pubblico → getPublicUrl, come i cataloghi)
  const allegatiPdf: { id: string; nome: string; storage_path: string }[] = prev.allegati_pdf ?? []
  const allegati_pdf_data = allegatiPdf.map((a) => ({
    id: a.id,
    nome: a.nome,
    url: supabase.storage.from('preventivi-allegati').getPublicUrl(a.storage_path).data.publicUrl,
  }))

  // Allegati calcoli (PDF interni, bucket privato → URL firmati)
  let allegati_calcoli_data: { id: string; nome: string; storage_path: string; url: string }[] = []
  const { data: allegati } = await supabase
    .from('allegati_calcoli')
    .select('id, nome, storage_path')
    .eq('preventivo_id', id)
    .order('ordine')
  if (allegati && allegati.length > 0) {
    const signed = await Promise.all(
      allegati.map(async (a) => {
        const { data } = await supabase.storage
          .from('allegati-calcoli')
          .createSignedUrl(a.storage_path, 3600)
        return { id: a.id, nome: a.nome, storage_path: a.storage_path, url: data?.signedUrl ?? '' }
      })
    )
    allegati_calcoli_data = signed
  }

  return { ...prev, articoli: articoliConQuota, cataloghi_allegati_data, allegati_pdf_data, allegati_calcoli_data }
}

export async function setCataloghiAllegati(
  preventivoId: string,
  catalogoIds: string[]
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('preventivi')
    .update({ cataloghi_allegati: catalogoIds })
    .eq('id', preventivoId)
  if (error) throw new Error(error.message)
  revalidatePath(`/preventivi/${preventivoId}`)
}

/** Aggiunge un PDF (caricato dal dispositivo) all'elenco allegati_pdf del preventivo */
export async function addAllegatoPdf(
  preventivoId: string,
  nome: string,
  storagePath: string
): Promise<void> {
  const supabase = await createClient()
  const { data: prev, error: readErr } = await supabase
    .from('preventivi')
    .select('allegati_pdf')
    .eq('id', preventivoId)
    .single()
  if (readErr || !prev) throw new Error('Preventivo non trovato')

  const correnti: { id: string; nome: string; storage_path: string }[] = prev.allegati_pdf ?? []
  const nuovi = [...correnti, { id: crypto.randomUUID(), nome, storage_path: storagePath }]

  const { error } = await supabase
    .from('preventivi')
    .update({ allegati_pdf: nuovi })
    .eq('id', preventivoId)
  if (error) throw new Error(error.message)
  revalidatePath(`/preventivi/${preventivoId}`)
}

/** Rimuove un PDF allegato dall'elenco e cancella il file da Storage */
export async function removeAllegatoPdf(
  preventivoId: string,
  allegatoId: string
): Promise<void> {
  const supabase = await createClient()
  const { data: prev, error: readErr } = await supabase
    .from('preventivi')
    .select('allegati_pdf')
    .eq('id', preventivoId)
    .single()
  if (readErr || !prev) throw new Error('Preventivo non trovato')

  const correnti: { id: string; nome: string; storage_path: string }[] = prev.allegati_pdf ?? []
  const daRimuovere = correnti.find((a) => a.id === allegatoId)
  const nuovi = correnti.filter((a) => a.id !== allegatoId)

  const { error } = await supabase
    .from('preventivi')
    .update({ allegati_pdf: nuovi })
    .eq('id', preventivoId)
  if (error) throw new Error(error.message)

  // Cancella il file da Storage (best-effort)
  if (daRimuovere) {
    await supabase.storage.from('preventivi-allegati').remove([daRimuovere.storage_path])
  }
  revalidatePath(`/preventivi/${preventivoId}`)
}

export async function getArticoliPreventivo(
  preventivoId: string
): Promise<ArticoloPreventivoRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('articoli_preventivo')
    .select('*')
    .eq('preventivo_id', preventivoId)
    .order('ordine')

  if (error) throw new Error(error.message)
  return data ?? []
}

export async function createPreventivo(input: PreventivoInput): Promise<{ id: string }> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  // ── Auto-numerazione ────────────────────────────────────────────────────────
  let numeroFinale = input.numero || null

  // Legge settings e profilo utente in parallelo
  const { data: { user } } = await supabase.auth.getUser()
  const [{ data: settingsRow }, { data: userProfile }] = await Promise.all([
    supabase
      .from('settings')
      .select('num_prefisso, num_operatore, num_padding')
      .eq('organization_id', orgId)
      .maybeSingle(),
    user
      ? supabase.from('profiles').select('operatore').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  // Operatore: prima dal profilo utente, poi da settings come fallback
  const operatoreFinale = userProfile?.operatore ?? settingsRow?.num_operatore ?? null

  if (settingsRow?.num_prefisso) {
    // Incremento atomico: evita numeri duplicati in caso di richieste concorrenti
    const { data: counter } = await supabase.rpc('increment_num_contatore', { p_org_id: orgId })
    const row = counter?.[0]
    if (row) {
      numeroFinale = generaNumeroPreventivo(
        settingsRow.num_prefisso,
        row.num_contatore,
        row.num_anno,
        operatoreFinale,
        settingsRow.num_padding ?? 2
      )
    }
  }
  // ────────────────────────────────────────────────────────────────────────────

  // ── Auto-salvataggio cliente in anagrafica (solo inserimento manuale) ────────
  let clienteIdFinale = input.clienteId || null
  if (!clienteIdFinale) {
    const snap = input.clienteSnapshot
    const hasNome = snap.tipo === 'azienda'
      ? !!snap.ragione_sociale?.trim()
      : !!(snap.nome?.trim() || snap.cognome?.trim())
    if (hasNome) {
      const parsed = clienteSchema.safeParse({
        tipo: snap.tipo ?? 'privato',
        ragione_sociale: snap.ragione_sociale ?? null,
        nome: snap.nome ?? null,
        cognome: snap.cognome ?? null,
        telefono: snap.telefono ?? null,
        email: snap.email || null,
        via: snap.via ?? null,
        civico: snap.civico ?? null,
        cap: snap.cap ?? null,
        citta: snap.citta ?? null,
        provincia: snap.provincia ?? null,
        nazione: snap.nazione ?? null,
        codice_sdi: snap.codice_sdi ?? null,
        cantiere: snap.cantiere ?? null,
        cf_piva: snap.cf_piva ?? null,
      })
      if (parsed.success) {
        const { data: nuovoCliente } = await supabase
          .from('clienti')
          .insert({ ...parsed.data, organization_id: orgId })
          .select('id')
          .single()
        if (nuovoCliente) {
          clienteIdFinale = nuovoCliente.id
          revalidatePath('/clienti')
        }
      }
    }
  }
  // ────────────────────────────────────────────────────────────────────────────

  // Fetch regole una sola volta (trasporto + sconto fornitore)
  const listinoIds = [...new Set(input.articoli.map((a) => a.listino_id).filter((id): id is string => !!id))]
  const listinoLiberoIds = [...new Set(input.articoli.map((a) => a.listino_libero_id).filter((id): id is string => !!id))]
  const [regole, regoleLiberi] = await Promise.all([
    getRegoleTrasporto(listinoIds),
    getRegoleTrasportoLiberi(listinoLiberoIds),
  ])

  const totalePezzi = calcolaTotalePezzi(input.articoli)
  const { articoliConCosto: articoliConCostoBase, totaleCostiAcquisto } = await calcolaCostiAcquistoInput(input.articoli, regole)
  // Gli articoli arrivano col mio prezzo: la provvigione (se c'e') si applica qui a righe e trasporto,
  // e le righe vengono salvate gia' maggiorate (il cliente vede solo quei prezzi).
  const {
    articoli: articoliConCosto, provvigionePct, provvigioneImporto, scontoPct,
    subtotale, speseTrasporto, riepilogoIva, ivaTotale, importoSconto, totaleArticoli, totaleFinale,
  } = calcolaTotaliConProvvigione({
    articoliBase: articoliConCostoBase,
    trasportoBase: calcolaSpeseTrasportoInput(input.articoli, regole, regoleLiberi),
    quoteBase: calcolaQuoteTrasportoPerArticolo(input.articoli, regole, regoleLiberi),
    scontoGlobale: input.scontoGlobale,
    scontoImportoFisso: input.scontoImportoFisso ?? null,
    provvigionePct: input.provvigionePercentuale ?? 0,
    provvigioneImportoFisso: input.provvigioneImportoFisso ?? null,
  })

  const { data: prev, error: prevErr } = await supabase
    .from('preventivi')
    .insert({
      organization_id: orgId,
      cliente_id: clienteIdFinale,
      numero: numeroFinale,
      cliente_snapshot: input.clienteSnapshot,
      // Con sconto in euro, la % salvata e' quella sul lordo attuale (provvigione compresa)
      sconto_globale: scontoPct,
      sconto_importo_fisso: input.scontoImportoFisso ?? null,
      provvigione_percentuale: provvigionePct,
      provvigione_importo_fisso: provvigionePct > 0 ? (input.provvigioneImportoFisso ?? null) : null,
      provvigione_importo: provvigioneImporto,
      mostra_sconto_riga: input.mostraSconto,
      note: input.note || null,
      subtotale,
      importo_sconto: importoSconto,
      totale_articoli: totaleArticoli,
      spese_trasporto: speseTrasporto,
      modalita_trasporto: 'ripartito',
      totale_costi_acquisto: totaleCostiAcquisto,
      iva_totale: ivaTotale,
      riepilogo_iva: riepilogoIva,
      totale_finale: totaleFinale,
      totale_pezzi: totalePezzi,
    })
    .select('id')
    .single()

  if (prevErr) throw new Error(prevErr.message)

  if (articoliConCosto.length > 0) {
    const { error: artErr } = await supabase.from('articoli_preventivo').insert(
      articoliConCosto.map((a, i) => {
        const { quota_trasporto: _qt, config_scorrevole, config_su_misura, config_fppro, config_inox, ...articoloDb } = a
        return { ...articoloDb, omaggio: a.omaggio ?? false, config_scorrevole: config_scorrevole ?? null, config_su_misura: config_su_misura ?? null, config_fppro: config_fppro ?? null, config_inox: config_inox ?? null, preventivo_id: prev.id, organization_id: orgId, ordine: i }
      })
    )
    if (artErr) {
      // Rollback manuale: elimina il preventivo orfano
      await supabase.from('preventivi').delete().eq('id', prev.id)
      throw new Error(artErr.message)
    }
  }

  revalidatePath('/preventivi')
  return { id: prev.id }
}

export async function updatePreventivo(
  id: string,
  input: PreventivoInput
): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  const listinoIds = [...new Set(input.articoli.map((a) => a.listino_id).filter((id): id is string => !!id))]
  const listinoLiberoIds = [...new Set(input.articoli.map((a) => a.listino_libero_id).filter((id): id is string => !!id))]
  const [regole, regoleLiberi] = await Promise.all([
    getRegoleTrasporto(listinoIds),
    getRegoleTrasportoLiberi(listinoLiberoIds),
  ])

  const totalePezzi = calcolaTotalePezzi(input.articoli)
  const { articoliConCosto: articoliConCostoBase, totaleCostiAcquisto } = await calcolaCostiAcquistoInput(input.articoli, regole)
  // Gli articoli arrivano col mio prezzo: la provvigione (se c'e') si applica qui a righe e trasporto,
  // e le righe vengono salvate gia' maggiorate (il cliente vede solo quei prezzi).
  const {
    articoli: articoliConCosto, provvigionePct, provvigioneImporto, scontoPct,
    subtotale, speseTrasporto, riepilogoIva, ivaTotale, importoSconto, totaleArticoli, totaleFinale,
  } = calcolaTotaliConProvvigione({
    articoliBase: articoliConCostoBase,
    trasportoBase: calcolaSpeseTrasportoInput(input.articoli, regole, regoleLiberi),
    quoteBase: calcolaQuoteTrasportoPerArticolo(input.articoli, regole, regoleLiberi),
    scontoGlobale: input.scontoGlobale,
    scontoImportoFisso: input.scontoImportoFisso ?? null,
    provvigionePct: input.provvigionePercentuale ?? 0,
    provvigioneImportoFisso: input.provvigioneImportoFisso ?? null,
  })

  const { error: prevErr } = await supabase
    .from('preventivi')
    .update({
      cliente_id: input.clienteId || null,
      numero: input.numero || null,
      cliente_snapshot: input.clienteSnapshot,
      // Con sconto in euro, la % salvata e' quella sul lordo attuale (provvigione compresa)
      sconto_globale: scontoPct,
      sconto_importo_fisso: input.scontoImportoFisso ?? null,
      provvigione_percentuale: provvigionePct,
      provvigione_importo_fisso: provvigionePct > 0 ? (input.provvigioneImportoFisso ?? null) : null,
      provvigione_importo: provvigioneImporto,
      mostra_sconto_riga: input.mostraSconto,
      note: input.note || null,
      subtotale,
      importo_sconto: importoSconto,
      totale_articoli: totaleArticoli,
      spese_trasporto: speseTrasporto,
      modalita_trasporto: 'ripartito',
      totale_costi_acquisto: totaleCostiAcquisto,
      iva_totale: ivaTotale,
      riepilogo_iva: riepilogoIva,
      totale_finale: totaleFinale,
      totale_pezzi: totalePezzi,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (prevErr) throw new Error(prevErr.message)

  // Sostituisce tutti gli articoli
  await supabase.from('articoli_preventivo').delete().eq('preventivo_id', id)

  if (articoliConCosto.length > 0) {
    const { error: artErr } = await supabase.from('articoli_preventivo').insert(
      articoliConCosto.map((a, i) => {
        const { quota_trasporto: _qt, config_scorrevole, config_su_misura, config_fppro, config_inox, ...articoloDb } = a
        return { ...articoloDb, omaggio: a.omaggio ?? false, config_scorrevole: config_scorrevole ?? null, config_su_misura: config_su_misura ?? null, config_fppro: config_fppro ?? null, config_inox: config_inox ?? null, preventivo_id: id, organization_id: orgId, ordine: i }
      })
    )
    if (artErr) throw new Error(artErr.message)
  }

  revalidatePath('/preventivi')
  revalidatePath(`/preventivi/${id}`)
}

export async function duplicaPreventivo(id: string): Promise<{ id: string }> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  // Legge preventivo sorgente + articoli
  const [{ data: src, error: srcErr }, { data: srcArticoli, error: artErr }] = await Promise.all([
    supabase.from('preventivi').select('*').eq('id', id).single(),
    supabase.from('articoli_preventivo').select('*').eq('preventivo_id', id).order('ordine'),
  ])
  if (srcErr || !src) throw new Error('Preventivo non trovato')
  if (artErr) throw new Error(artErr.message)

  // ── Genera nuovo numero ───────────────────────────────────────────────────
  const { data: { user } } = await supabase.auth.getUser()
  const [{ data: settingsRow }, { data: userProfile }] = await Promise.all([
    supabase
      .from('settings')
      .select('num_prefisso, num_operatore, num_padding')
      .eq('organization_id', orgId)
      .maybeSingle(),
    user
      ? supabase.from('profiles').select('operatore').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const operatoreFinale = userProfile?.operatore ?? settingsRow?.num_operatore ?? null

  let numeroFinale: string | null = null
  if (settingsRow?.num_prefisso) {
    const { data: counter } = await supabase.rpc('increment_num_contatore', { p_org_id: orgId })
    const row = counter?.[0]
    if (row) {
      numeroFinale = generaNumeroPreventivo(
        settingsRow.num_prefisso,
        row.num_contatore,
        row.num_anno,
        operatoreFinale,
        settingsRow.num_padding ?? 2
      )
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  // Inserisce nuovo preventivo (stato = bozza, share azzerato)
  const { data: newPrev, error: newErr } = await supabase
    .from('preventivi')
    .insert({
      organization_id: orgId,
      cliente_id: src.cliente_id,
      numero: numeroFinale,
      cliente_snapshot: src.cliente_snapshot,
      sconto_globale: src.sconto_globale,
      sconto_importo_fisso: src.sconto_importo_fisso ?? null,
      provvigione_percentuale: src.provvigione_percentuale ?? 0,
      provvigione_importo_fisso: src.provvigione_importo_fisso ?? null,
      provvigione_importo: src.provvigione_importo ?? 0,
      mostra_sconto_riga: src.mostra_sconto_riga ?? false,
      note: src.note,
      subtotale: src.subtotale,
      importo_sconto: src.importo_sconto,
      totale_articoli: src.totale_articoli,
      spese_trasporto: src.spese_trasporto,
      modalita_trasporto: src.modalita_trasporto,
      totale_costi_acquisto: src.totale_costi_acquisto,
      iva_totale: src.iva_totale,
      riepilogo_iva: src.riepilogo_iva,
      totale_finale: src.totale_finale,
      totale_pezzi: src.totale_pezzi,
      stato: 'bozza',
      share_token: null,
      condiviso_at: null,
      visualizzato_at: null,
    })
    .select('id')
    .single()

  if (newErr || !newPrev) throw new Error(newErr?.message ?? 'Errore creazione duplicato')

  // Copia articoli
  if (srcArticoli && srcArticoli.length > 0) {
    const { error: insErr } = await supabase.from('articoli_preventivo').insert(
      srcArticoli.map(({ id: _id, preventivo_id: _pid, created_at: _ca, ...rest }) => ({
        ...rest,
        preventivo_id: newPrev.id,
        organization_id: orgId,
      }))
    )
    if (insErr) {
      await supabase.from('preventivi').delete().eq('id', newPrev.id)
      throw new Error(insErr.message)
    }
  }

  revalidatePath('/preventivi')
  return { id: newPrev.id }
}

/** Lista leggera di preventivi per il dialog "Copia in" (senza il side-effect di marcatura scaduti) */
export async function getPreventiviPerCopia(): Promise<
  Pick<Preventivo, 'id' | 'numero' | 'cliente_snapshot' | 'totale_finale' | 'created_at' | 'stato' | 'firma_stato'>[]
> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('preventivi')
    .select('id, numero, cliente_snapshot, totale_finale, created_at, stato, firma_stato')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data ?? []
}

/**
 * Ricalcola e risalva i totali di un preventivo leggendo le righe articolo dal DB.
 * Preserva i costi di acquisto memorizzati (non li ri-deriva dal listino):
 * dedicato alla copia voce. updatePreventivo usa la propria logica (ri-deriva i costi).
 */
async function ricalcolaTotaliPreventivo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  preventivoId: string
): Promise<void> {
  const [{ data: prev }, { data: articoli }] = await Promise.all([
    supabase.from('preventivi').select('sconto_globale, sconto_importo_fisso, provvigione_percentuale').eq('id', preventivoId).single(),
    supabase.from('articoli_preventivo').select('*').eq('preventivo_id', preventivoId),
  ])
  if (!prev) throw new Error('Preventivo non trovato')
  const righe = (articoli ?? []) as ArticoloPreventivoRow[]

  const listinoIds = [...new Set(righe.map((a) => a.listino_id).filter((id): id is string => !!id))]
  const listinoLiberoIds = [...new Set(righe.map((a) => a.listino_libero_id).filter((id): id is string => !!id))]
  const [regole, regoleLiberi] = await Promise.all([
    getRegoleTrasporto(listinoIds),
    getRegoleTrasportoLiberi(listinoLiberoIds),
  ])

  // Le righe in DB hanno gia' la provvigione: si torna al mio prezzo e si riapplica la stessa
  // percentuale (un eventuale importo fisso in euro non vale piu', il lordo e' cambiato).
  const pctSalvata = Number(prev.provvigione_percentuale) || 0
  const righeBase = togliProvvigione(righe, pctSalvata)
  const totalePezzi = calcolaTotalePezzi(righe)
  const totaleCostiAcquisto = righe.reduce((sum, a) => sum + (a.costo_acquisto_unitario ?? 0) * a.quantita, 0)
  const {
    provvigionePct, provvigioneImporto, scontoPct,
    subtotale, speseTrasporto, riepilogoIva, ivaTotale, importoSconto, totaleArticoli, totaleFinale,
  } = calcolaTotaliConProvvigione({
    articoliBase: righeBase,
    trasportoBase: calcolaSpeseTrasportoInput(righeBase, regole, regoleLiberi),
    quoteBase: calcolaQuoteTrasportoPerArticolo(righeBase, regole, regoleLiberi),
    scontoGlobale: prev.sconto_globale ?? 0,
    scontoImportoFisso: prev.sconto_importo_fisso ?? null,
    provvigionePct: pctSalvata,
    provvigioneImportoFisso: null,
  })

  const { error } = await supabase
    .from('preventivi')
    .update({
      subtotale,
      importo_sconto: importoSconto,
      totale_articoli: totaleArticoli,
      spese_trasporto: speseTrasporto,
      totale_costi_acquisto: totaleCostiAcquisto,
      iva_totale: ivaTotale,
      riepilogo_iva: riepilogoIva,
      totale_finale: totaleFinale,
      totale_pezzi: totalePezzi,
      sconto_globale: scontoPct,
      provvigione_percentuale: provvigionePct,
      provvigione_importo_fisso: null,
      provvigione_importo: provvigioneImporto,
    })
    .eq('id', preventivoId)
  if (error) throw new Error(error.message)
}

/**
 * Copia una voce articolo da un preventivo in un altro preventivo esistente.
 * L'articolo sorgente resta intatto (duplicazione); i totali del target vengono ricalcolati.
 */
export async function copiaArticoloInPreventivo(
  articoloId: string,
  targetPreventivoId: string
): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  const [{ data: articolo, error: artErr }, { data: target, error: tgtErr }] = await Promise.all([
    supabase.from('articoli_preventivo').select('*').eq('id', articoloId).eq('organization_id', orgId).single(),
    supabase.from('preventivi').select('id, firma_stato, provvigione_percentuale').eq('id', targetPreventivoId).eq('organization_id', orgId).single(),
  ])
  if (artErr || !articolo) throw new Error('Articolo non trovato')
  if (tgtErr || !target) throw new Error('Preventivo di destinazione non trovato')
  if (target.firma_stato === 'in_attesa' || target.firma_stato === 'firmato') {
    throw new Error('Impossibile copiare in un preventivo con firma in corso o firmato')
  }

  // ordine = max + 1 fra gli articoli del target
  const { data: maxRow } = await supabase
    .from('articoli_preventivo')
    .select('ordine')
    .eq('preventivo_id', targetPreventivoId)
    .order('ordine', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nuovoOrdine = (maxRow?.ordine ?? -1) + 1

  // La riga sorgente ha i prezzi con la provvigione del SUO preventivo: si torna al mio prezzo
  // e si applica quella del preventivo di destinazione.
  const { data: sorgente, error: srcErr } = await supabase.from('preventivi').select('provvigione_percentuale')
    .eq('id', (articolo as ArticoloPreventivoRow).preventivo_id).single()
  // Senza la provvigione del sorgente la riga arriverebbe col prezzo sbagliato: meglio fermarsi
  if (srcErr || !sorgente) throw new Error('Preventivo di origine non leggibile, riprova')
  const [articoloTarget] = applicaProvvigione(
    togliProvvigione([articolo as ArticoloPreventivoRow], Number(sorgente?.provvigione_percentuale) || 0),
    Number(target.provvigione_percentuale) || 0,
  )
  const { id: _id, preventivo_id: _pid, created_at: _ca, ordine: _ord, ...rest } = articoloTarget
  const { error: insErr } = await supabase.from('articoli_preventivo').insert({
    ...rest,
    preventivo_id: targetPreventivoId,
    organization_id: orgId,
    ordine: nuovoOrdine,
  })
  if (insErr) throw new Error(insErr.message)

  await ricalcolaTotaliPreventivo(supabase, targetPreventivoId)

  revalidatePath('/preventivi')
  revalidatePath(`/preventivi/${targetPreventivoId}`)
}

/**
 * Righe di un rilievo FP PRO o di un progetto inox aggiunte a un preventivo esistente (invece di crearne uno nuovo).
 * Le righe arrivano col mio prezzo: si applica la provvigione del preventivo, vanno in fondo e
 * i totali si ricalcolano. sostituisci = prima toglie le righe gia' venute da quel rilievo o
 * progetto inox (scelta dell'utente al momento del trasferimento). Le nuove si scrivono PRIMA di
 * togliere le vecchie: se l'inserimento fallisce, il preventivo resta com'era.
 */
export async function aggiungiRigheRilievoAPreventivo(
  preventivoId: string,
  articoli: PreventivoInput['articoli'],
  sostituisci: SostituisciRighe,
): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data: target, error: tgtErr } = await supabase.from('preventivi')
    .select('id, firma_stato, provvigione_percentuale').eq('id', preventivoId).eq('organization_id', orgId).maybeSingle()
  if (tgtErr) throw new Error(tgtErr.message)
  if (!target) throw new Error('Preventivo non trovato')
  if (target.firma_stato === 'in_attesa' || target.firma_stato === 'firmato') {
    throw new Error('Il preventivo ha una firma in corso o e\' firmato: non si puo\' modificare')
  }

  const { data: esistenti, error: eEs } = await supabase.from('articoli_preventivo')
    .select('id, ordine, config_fppro, config_inox').eq('preventivo_id', preventivoId).eq('organization_id', orgId)
  if (eEs) throw new Error(eEs.message)
  const daTogliere = righeDaSostituire((esistenti ?? []) as { id: string; config_fppro: unknown; config_inox: unknown }[], sostituisci)
  const ordineDa = Math.max(-1, ...(esistenti ?? []).map(r => Number(r.ordine) || 0)) + 1

  const righe = applicaProvvigione(articoli, Number(target.provvigione_percentuale) || 0)
  if (righe.length > 0) {
    const { error: insErr } = await supabase.from('articoli_preventivo').insert(
      righe.map((a, i) => {
        const { quota_trasporto: _qt, config_scorrevole, config_su_misura, config_fppro, config_inox, ...articoloDb } = a
        return { ...articoloDb, omaggio: a.omaggio ?? false, config_scorrevole: config_scorrevole ?? null, config_su_misura: config_su_misura ?? null, config_fppro: config_fppro ?? null, config_inox: config_inox ?? null, preventivo_id: preventivoId, organization_id: orgId, ordine: ordineDa + i }
      }),
    )
    if (insErr) throw new Error(insErr.message)
  }
  if (daTogliere.length > 0) {
    const { error: delErr } = await supabase.from('articoli_preventivo').delete()
      .eq('organization_id', orgId).in('id', daTogliere)
    if (delErr) throw new Error(delErr.message)
  }

  await ricalcolaTotaliPreventivo(supabase, preventivoId)
  revalidatePath('/preventivi')
  revalidatePath(`/preventivi/${preventivoId}`)
}

export async function deletePreventivo(id: string): Promise<void> {
  const supabase = await createClient()

  // Cleanup immagini voci libere da Storage prima di eliminare il preventivo
  const { data: articoliConImg } = await supabase
    .from('articoli_preventivo')
    .select('immagine_url')
    .eq('preventivo_id', id)
    .eq('tipo', 'libera')
    .not('immagine_url', 'is', null)

  if (articoliConImg && articoliConImg.length > 0) {
    const bucket = 'preventivi-allegati'
    const bucketPrefix = `/storage/v1/object/public/${bucket}/`
    const paths = articoliConImg
      .map((a) => {
        const url = a.immagine_url as string
        const idx = url.indexOf(bucketPrefix)
        return idx >= 0 ? url.slice(idx + bucketPrefix.length) : null
      })
      .filter((p): p is string => p !== null)
    if (paths.length > 0) {
      await supabase.storage.from(bucket).remove(paths)
    }
  }

  // Cleanup PDF allegati dal dispositivo (bucket pubblico preventivi-allegati)
  const { data: prevAllegati } = await supabase
    .from('preventivi')
    .select('allegati_pdf')
    .eq('id', id)
    .single()
  const allegatiPdf: { storage_path: string }[] = prevAllegati?.allegati_pdf ?? []
  if (allegatiPdf.length > 0) {
    await supabase.storage
      .from('preventivi-allegati')
      .remove(allegatiPdf.map((a) => a.storage_path))
  }

  const { error } = await supabase.from('preventivi').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/preventivi')
}

export async function aggiornaStatoPreventivo(
  id: string,
  stato: import('@/types/preventivo').StatoPreventivo
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('preventivi')
    .update({ stato })
    .eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath(`/preventivi/${id}`)
  revalidatePath('/preventivi')
  revalidatePath('/')
}
