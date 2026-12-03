'use server'

import type { CategoriaCalendario } from '@/lib/produzione-calendario'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import {
  calcolaTotaleOrdine,
  isInRitardo,
  normalizzaNumeroOrdine,
  noteEventoOrdine,
  prossimoNumeroOrdine,
} from '@/lib/produzione'
import {
  STATI_COMMESSA_PRODUZIONE, STATO_COMMESSA_LIMBO, TIPI_DOCUMENTO_PRODUZIONE_VALUES,
} from '@/types/produzione'
import type {
  OrdineCompleto,
  OrdineConCommessa,
  OrdineConContesto,
  CommessaOpzione,
  OrdineInput,
  EventoOrdineInput,
  RigaOrdine,
  StatoOrdine,
  CommessaProduzione,
} from '@/types/produzione'
import type { StatoCommessa } from '@/types/commessa'
import { calcolaAvanzamento, AVANZAMENTO_VUOTO } from '@/lib/avanzamento'
import { getAspettiTipo } from '@/actions/calendario'
import { getSettings, getLogoSignedUrl } from '@/actions/impostazioni'

type FornitoreOpzione = {
  id: string; nome: string; email: string | null; richiede_conferma: boolean
  categoria_calendario: CategoriaCalendario | null
}

// I NUMERIC arrivano da PostgREST come stringhe. Il null va tenuto tale: i
// separatori non hanno quantita', e Number(null) la trasformerebbe in 0.
const numeraRighe = (righe: RigaOrdine[]): RigaOrdine[] =>
  righe.map((r) => ({
    ...r,
    quantita: r.quantita === null ? null : Number(r.quantita),
    prezzo_unitario: r.prezzo_unitario === null ? null : Number(r.prezzo_unitario),
  }))

export async function getFornitoriPerOrdine(): Promise<FornitoreOpzione[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('fornitori')
    .select('id, nome, email, richiede_conferma, categoria_calendario')
    .eq('organization_id', orgId)
    .order('nome', { ascending: true })
  return data ?? []
}

/** Descrizioni già usate per quel fornitore, più frequenti in cima. */
export async function getDescrizioniFornitore(fornitoreId: string): Promise<string[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('righe_ordine_fornitore')
    .select('descrizione, ordini_fornitore!inner(fornitore_id)')
    .eq('organization_id', orgId)
    .eq('ordini_fornitore.fornitore_id', fornitoreId)
    .limit(500)

  const frequenze = new Map<string, number>()
  for (const riga of data ?? []) {
    const d = riga.descrizione.trim()
    if (!d) continue
    frequenze.set(d, (frequenze.get(d) ?? 0) + 1)
  }
  return [...frequenze.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([descrizione]) => descrizione)
}

function componiOrdini(
  ordini: {
    id: string
    fornitore_id: string | null
    data_consegna_prevista: string | null
    stato: StatoOrdine
    [k: string]: unknown
  }[],
  fornitori: FornitoreOpzione[],
  righePerOrdine: Map<string, RigaOrdine[]>
): OrdineCompleto[] {
  const nomeFornitore = new Map(fornitori.map((f) => [f.id, f.nome]))
  return ordini.map((o) => {
    const righe = righePerOrdine.get(o.id) ?? []
    return {
      ...(o as unknown as OrdineCompleto),
      righe,
      fornitore_nome: o.fornitore_id ? (nomeFornitore.get(o.fornitore_id) ?? null) : null,
      totale: calcolaTotaleOrdine(righe),
      in_ritardo: isInRitardo(o.data_consegna_prevista, o.stato),
    }
  })
}

export async function getOrdiniCommessa(commessaId: string): Promise<OrdineCompleto[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  const [{ data: ordini }, fornitori] = await Promise.all([
    supabase
      .from('ordini_fornitore')
      .select('*')
      .eq('organization_id', orgId)
      .eq('commessa_id', commessaId)
      .order('data_ordine', { ascending: false }),
    getFornitoriPerOrdine(),
  ])
  if (!ordini || ordini.length === 0) return []

  const { data: righe } = await supabase
    .from('righe_ordine_fornitore')
    .select('*')
    .in('ordine_id', ordini.map((o) => o.id))
    .order('ordine', { ascending: true })

  const righePerOrdine = new Map<string, RigaOrdine[]>()
  for (const r of numeraRighe((righe ?? []) as RigaOrdine[])) {
    righePerOrdine.set(r.ordine_id, [...(righePerOrdine.get(r.ordine_id) ?? []), r])
  }
  return componiOrdini(ordini, fornitori, righePerOrdine)
}

/** Commesse selezionabili nel dialog ordine (dal magazzino). */
export async function getCommessePerOrdine(): Promise<CommessaOpzione[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('commesse')
    .select('id, numero_commessa, cliente_nome, stato')
    .eq('organization_id', orgId)
    // Una vendita online non si ordina a un fornitore: non ha lavorazione.
    .eq('anonima', false)
    .order('data_conferma', { ascending: false })
  return (data ?? []) as CommessaOpzione[]
}

/**
 * Tutti gli ordini dell'organizzazione (commessa + magazzino), con il
 * contesto commessa quando presente. Usato nell'elenco ordini del magazzino.
 */
export async function getTuttiGliOrdini(): Promise<OrdineConContesto[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  const [{ data: ordini }, fornitori] = await Promise.all([
    supabase
      .from('ordini_fornitore')
      .select('*')
      .eq('organization_id', orgId)
      .order('data_ordine', { ascending: false }),
    getFornitoriPerOrdine(),
  ])
  if (!ordini || ordini.length === 0) return []

  const { data: righe } = await supabase
    .from('righe_ordine_fornitore')
    .select('*')
    .in('ordine_id', ordini.map((o) => o.id))
    .order('ordine', { ascending: true })

  const righePerOrdine = new Map<string, RigaOrdine[]>()
  for (const r of numeraRighe((righe ?? []) as RigaOrdine[])) {
    righePerOrdine.set(r.ordine_id, [...(righePerOrdine.get(r.ordine_id) ?? []), r])
  }

  const commessaIds = [...new Set(ordini.map((o) => o.commessa_id).filter((v): v is string => !!v))]
  const commesseMap = new Map<string, { numero_commessa: string; cliente_nome: string }>()
  if (commessaIds.length > 0) {
    const { data: commesse } = await supabase
      .from('commesse')
      .select('id, numero_commessa, cliente_nome')
      .eq('organization_id', orgId)
      .in('id', commessaIds)
    for (const c of commesse ?? []) {
      commesseMap.set(c.id, { numero_commessa: c.numero_commessa, cliente_nome: c.cliente_nome })
    }
  }

  const completi = componiOrdini(ordini, fornitori, righePerOrdine)
  return completi.map((o) => {
    const ctx = o.commessa_id ? commesseMap.get(o.commessa_id) : undefined
    return {
      ...o,
      numero_commessa: ctx?.numero_commessa ?? null,
      cliente_nome: ctx?.cliente_nome ?? null,
    }
  })
}

/**
 * Un solo ordine con righe e contesto commessa, piu' l'intestazione aziendale:
 * quanto serve per generarne il PDF da fuori dall'elenco ordini (es. dal calendario).
 */
export async function getOrdinePerPdf(ordineId: string): Promise<{
  ordine: OrdineConContesto
  intestazione: { denominazione: string; indirizzo: string; piva: string; logoUrl: string | null }
} | null> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const [{ data: ordine }, fornitori, settings] = await Promise.all([
    supabase.from('ordini_fornitore').select('*').eq('organization_id', orgId).eq('id', ordineId).maybeSingle(),
    getFornitoriPerOrdine(),
    getSettings(),
  ])
  if (!ordine) return null

  const [{ data: righe }, { data: commessa }, logoUrl] = await Promise.all([
    supabase.from('righe_ordine_fornitore').select('*').eq('ordine_id', ordineId).order('ordine', { ascending: true }),
    ordine.commessa_id
      ? supabase.from('commesse').select('numero_commessa, cliente_nome').eq('id', ordine.commessa_id).maybeSingle()
      : Promise.resolve({ data: null }),
    settings?.logo_url ? getLogoSignedUrl(settings.logo_url) : Promise.resolve(null),
  ])
  const righePerOrdine = new Map<string, RigaOrdine[]>([[ordineId, numeraRighe((righe ?? []) as RigaOrdine[])]])
  const [completo] = componiOrdini([ordine], fornitori, righePerOrdine)
  const ctx = commessa as { numero_commessa: string; cliente_nome: string } | null
  return {
    ordine: { ...completo, numero_commessa: ctx?.numero_commessa ?? null, cliente_nome: ctx?.cliente_nome ?? null },
    intestazione: {
      denominazione: settings?.denominazione ?? 'A.L.M. Infissi',
      indirizzo: settings?.indirizzo ?? '',
      piva: settings?.piva ?? '',
      logoUrl,
    },
  }
}

/** La data di oggi come la legge isInRitardo (ora locale del server). */
function oggiLocaleISO(): string {
  const oggi = new Date()
  return `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}-${String(oggi.getDate()).padStart(2, '0')}`
}

/**
 * Gli arrivi in ritardo che non passano dalle card del cruscotto: ordini del
 * magazzino (senza commessa o con nominativo libero) e ordini di commesse fuori
 * dalla vista. Senza questi un ritardo dal magazzino non lo vedrebbe nessuno.
 */
async function getRitardiFuoriCruscotto(commesseInVista: Set<string>): Promise<OrdineConCommessa[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const [{ data: ordini }, fornitori] = await Promise.all([
    supabase
      .from('ordini_fornitore')
      .select('*')
      .eq('organization_id', orgId)
      .not('stato', 'in', '(arrivato,annullato)')
      .lt('data_consegna_prevista', oggiLocaleISO())
      .order('data_consegna_prevista', { ascending: true }),
    getFornitoriPerOrdine(),
  ])
  const fuori = (ordini ?? []).filter((o) => !o.commessa_id || !commesseInVista.has(o.commessa_id as string))
  if (fuori.length === 0) return []

  const commessaIds = [...new Set(fuori.map((o) => o.commessa_id).filter(Boolean))] as string[]
  const { data: commesse } = commessaIds.length
    ? await supabase.from('commesse').select('id, numero_commessa, cliente_nome').in('id', commessaIds)
    : { data: [] as { id: string; numero_commessa: string; cliente_nome: string }[] }
  const datiCommessa = new Map((commesse ?? []).map((c) => [c.id as string, c]))

  // Le righe qui non servono: il riquadro "Da fare" non le mostra.
  return componiOrdini(fuori, fornitori, new Map()).map((o) => {
    const c = o.commessa_id ? datiCommessa.get(o.commessa_id) : undefined
    return {
      ...o,
      numero_commessa: c?.numero_commessa ?? '',
      cliente_nome: c?.cliente_nome ?? o.riferimento_libero ?? '',
      fuori_cruscotto: true,
    }
  })
}

export async function getCruscottoProduzione(
  stati: StatoCommessa[] = STATI_COMMESSA_PRODUZIONE,
  archiviate = false
): Promise<{ daFare: OrdineConCommessa[]; commesse: CommessaProduzione[] }> {
  const base = await getCruscottoCommesse(stati, archiviate)
  // In archivio "Da fare" resta vuoto, come prima.
  if (archiviate) return base
  const extra = await getRitardiFuoriCruscotto(new Set(base.commesse.map((c) => c.id)))
  return { ...base, daFare: [...base.daFare, ...extra] }
}

async function getCruscottoCommesse(
  stati: StatoCommessa[],
  archiviate: boolean
): Promise<{ daFare: OrdineConCommessa[]; commesse: CommessaProduzione[] }> {
  const supabase = await createClient()
  const orgId = await getOrgId()

  // In vista archivio si mostrano tutte le commesse archiviate (ogni stato);
  // altrimenti solo quelle attive filtrate per stato.
  let query = supabase
    .from('commesse')
    .select('id, numero_commessa, cliente_nome, stato, data_conferma')
    .eq('organization_id', orgId)
    // Commesse solo contabili: nessuna scheda in produzione.
    .eq('anonima', false)
    .eq('archiviata', archiviate)
    // Il limbo non entra in Produzione da nessuna porta, nemmeno passando
    // uno `stati` che lo comprende: finche' non c'e' l'acconto non si parte.
    .neq('stato', STATO_COMMESSA_LIMBO)
  if (!archiviate) query = query.in('stato', stati)
  const { data: commesse } = await query.order('data_conferma', { ascending: false })

  if (!commesse || commesse.length === 0) return { daFare: [], commesse: [] }
  const commessaIds = commesse.map((c) => c.id)

  const [{ data: ordini }, { data: documenti }, { data: attivita }, aspetti, fornitori] = await Promise.all([
    supabase
      .from('ordini_fornitore')
      .select('*')
      .eq('organization_id', orgId)
      .in('commessa_id', commessaIds)
      .neq('stato', 'annullato'),
    supabase
      .from('documenti_commessa')
      .select('commessa_id, tipo_documento')
      .eq('organization_id', orgId)
      .in('commessa_id', commessaIds),
    // Le fasi programmate: l'anello di avanzamento sulla card nasce da qui.
    supabase
      .from('eventi_calendario')
      .select('commessa_id, tipo, stato')
      .eq('organization_id', orgId)
      .in('commessa_id', commessaIds)
      .neq('stato', 'annullato')
      .order('data', { ascending: true })
      .order('ora_inizio', { ascending: true }),
    getAspettiTipo(),
    getFornitoriPerOrdine(),
  ])

  const listaOrdini = ordini ?? []
  const { data: righe } = listaOrdini.length
    ? await supabase
        .from('righe_ordine_fornitore')
        .select('*')
        .in('ordine_id', listaOrdini.map((o) => o.id))
        .order('ordine', { ascending: true })
    : { data: [] }

  const righePerOrdine = new Map<string, RigaOrdine[]>()
  for (const r of numeraRighe((righe ?? []) as RigaOrdine[])) {
    righePerOrdine.set(r.ordine_id, [...(righePerOrdine.get(r.ordine_id) ?? []), r])
  }
  const completi = componiOrdini(listaOrdini, fornitori, righePerOrdine)
  const datiCommessa = new Map(commesse.map((c) => [c.id, c]))

  const daFare: OrdineConCommessa[] = archiviate
    ? []
    : completi
        .filter((o) => o.stato === 'da_ordinare' || o.in_ritardo)
        .map((o) => {
          const c = datiCommessa.get(o.commessa_id)
          return {
            ...o,
            numero_commessa: c?.numero_commessa ?? '',
            cliente_nome: c?.cliente_nome ?? '',
          }
        })
        .sort((a, b) => Number(b.in_ritardo) - Number(a.in_ritardo))

  const attivitaPerCommessa = new Map<string, { tipo: string; stato: string }[]>()
  for (const a of attivita ?? []) {
    if (!a.commessa_id) continue
    const precedenti = attivitaPerCommessa.get(a.commessa_id) ?? []
    precedenti.push({ tipo: a.tipo, stato: a.stato })
    attivitaPerCommessa.set(a.commessa_id, precedenti)
  }

  const docProduzione = (documenti ?? []).filter((d) =>
    TIPI_DOCUMENTO_PRODUZIONE_VALUES.includes(d.tipo_documento)
  )

  const cards: CommessaProduzione[] = commesse.map((c) => {
    const suoi = completi.filter((o) => o.commessa_id === c.id)
    return {
      id: c.id,
      numero_commessa: c.numero_commessa,
      cliente_nome: c.cliente_nome,
      stato: c.stato as StatoCommessa,
      data_conferma: c.data_conferma ?? null,
      ordini_aperti: suoi.filter((o) => o.stato !== 'arrivato').length,
      ordini_in_ritardo: suoi.filter((o) => o.in_ritardo).length,
      documenti: docProduzione.filter((d) => d.commessa_id === c.id).length,
      avanzamento: attivitaPerCommessa.has(c.id)
        ? calcolaAvanzamento(attivitaPerCommessa.get(c.id) ?? [], aspetti)
        : AVANZAMENTO_VUOTO,
    }
  })

  return { daFare, commesse: cards }
}

export async function getCommessaProduzione(commessaId: string): Promise<{
  id: string
  numero_commessa: string
  cliente_nome: string
  stato: StatoCommessa
  // Il blocco di appartenenza: serve solo a ricostruire il ritorno all'elenco
  // economico, che vive in /commesse/{gruppo_id}.
  gruppo_id: string | null
} | null> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('commesse')
    .select('id, numero_commessa, cliente_nome, stato, gruppo_id')
    .eq('id', commessaId)
    .eq('organization_id', orgId)
    .maybeSingle()
  return data as {
    id: string
    numero_commessa: string
    cliente_nome: string
    stato: StatoCommessa
    gruppo_id: string | null
  } | null
}

export async function getProssimoNumeroOrdine(): Promise<string> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const anno = new Date().getFullYear()
  const { data } = await supabase
    .from('ordini_fornitore')
    .select('numero_ordine')
    .eq('organization_id', orgId)
  return prossimoNumeroOrdine((data ?? []).map((o) => o.numero_ordine), anno)
}

async function salvaRighe(ordineId: string, orgId: string, righe: OrdineInput['righe']) {
  const supabase = await createClient()
  await supabase.from('righe_ordine_fornitore').delete().eq('ordine_id', ordineId)
  // I separatori restano anche se non hanno testo: sono righe vuote apposta.
  const valide = righe.filter((r) => r.tipo === 'separatore' || r.descrizione.trim() !== '')
  // Le righe vecchie sono gia' state cancellate qui sopra: uscire in silenzio
  // lascerebbe l'ordine senza nessuna riga e senza dirlo a nessuno. E'
  // successo davvero (ordine 042-2026), quindi qui si urla.
  if (valide.length === 0) throw new Error("L'ordine deve avere almeno una riga")
  // Il CHECK impone la quantita' ai soli articoli: senza questo controllo
  // l'insert fallirebbe con un errore generico invece di dire cosa manca.
  const senzaQuantita = valide.findIndex(
    (r) => r.tipo === 'articolo' && !(r.quantita !== null && r.quantita > 0)
  )
  if (senzaQuantita !== -1) {
    throw new Error(
      `Quantità mancante nella riga "${valide[senzaQuantita].descrizione.trim()}"`
    )
  }
  const { error } = await supabase.from('righe_ordine_fornitore').insert(
    valide.map((r, i) => {
      // Un separatore e' solo spazio: qualunque residuo di testo o prezzo
      // rimasto nella riga prima della conversione non va salvato.
      const separatore = r.tipo === 'separatore'
      return {
        ordine_id: ordineId,
        organization_id: orgId,
        tipo: r.tipo,
        descrizione: separatore ? '' : r.descrizione.trim(),
        codice_articolo: separatore ? null : r.codice_articolo?.trim() || null,
        finitura: separatore ? null : r.finitura?.trim() || null,
        quantita: separatore ? null : r.quantita,
        unita_misura: separatore ? '' : r.unita_misura,
        prezzo_unitario: separatore ? null : r.prezzo_unitario,
        ordine: i,
      }
    })
  )
  if (error) throw new Error(error.message)
}

/** Prima di salvare l'ordine: un evento senza giorno o con orari al contrario non si puo' creare. */
function controllaCalendario(input: OrdineInput) {
  if (!input.calendario) return
  if (!input.data_consegna_prevista) {
    throw new Error("Per inserire l'arrivo in calendario serve la data di consegna prevista")
  }
  if (!input.calendario.tipo) throw new Error('Scegli il tipo di attività per il calendario')
  if (input.calendario.ora_fine <= input.calendario.ora_inizio) {
    throw new Error("Calendario: l'orario di fine deve venire dopo quello di inizio")
  }
}

/**
 * Porta l'evento "arrivo previsto" dell'ordine allo stato chiesto: lo crea,
 * lo aggiorna (giorno = consegna prevista, note = fornitore e numero ordine) o lo toglie.
 */
async function sincronizzaEventoOrdine(
  ordineId: string, orgId: string, input: OrdineInput & { calendario: EventoOrdineInput | null },
) {
  const supabase = await createClient()
  const { data: esistenti, error: errLettura } = await supabase
    .from('eventi_calendario')
    .select('id')
    .eq('organization_id', orgId)
    .eq('ordine_id', ordineId)
    .order('created_at', { ascending: true })
  if (errLettura) throw new Error(errLettura.message)
  const ids = (esistenti ?? []).map((e) => e.id as string)

  if (!input.calendario) {
    if (ids.length) {
      const { error } = await supabase.from('eventi_calendario').delete().in('id', ids)
      if (error) throw new Error(error.message)
    }
    return
  }

  const [{ data: fornitore }, { data: commessa }, { data: { user } }] = await Promise.all([
    input.fornitore_id
      ? supabase.from('fornitori').select('nome').eq('id', input.fornitore_id).maybeSingle()
      : Promise.resolve({ data: null }),
    input.commessa_id
      ? supabase.from('commesse').select('cliente_nome').eq('id', input.commessa_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.auth.getUser(),
  ])
  const campi = {
    tipo: input.calendario.tipo,
    data: input.data_consegna_prevista,
    ora_inizio: input.calendario.ora_inizio,
    ora_fine: input.calendario.ora_fine,
    tutto_il_giorno: false,
    commessa_id: input.commessa_id,
    cliente_nome: (commessa as { cliente_nome?: string } | null)?.cliente_nome ?? null,
    fornitore_id: input.fornitore_id,
    ordine_id: ordineId,
    note: noteEventoOrdine((fornitore as { nome?: string } | null)?.nome, normalizzaNumeroOrdine(input.numero_ordine)),
  }

  if (ids.length === 0) {
    const { error } = await supabase.from('eventi_calendario').insert({
      ...campi,
      organization_id: orgId,
      created_by: user?.id ?? null,
      titolo: null,
      cliente_id: null,
      catena_id: null,
      confermato_cliente: false,
      visibile_produzione: true,
      visibile_amministrazione: false,
    })
    if (error) throw new Error(error.message)
    return
  }
  const [primo, ...doppi] = ids
  const { error } = await supabase
    .from('eventi_calendario')
    .update({ ...campi, updated_at: new Date().toISOString() })
    .eq('id', primo)
  if (error) throw new Error(error.message)
  if (doppi.length) await supabase.from('eventi_calendario').delete().in('id', doppi)
}

/** L'evento "arrivo previsto" di un ordine, per riaprirlo nella finestra dell'ordine. */
export async function getEventoOrdine(ordineId: string): Promise<EventoOrdineInput | null> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('eventi_calendario')
    .select('tipo, ora_inizio, ora_fine')
    .eq('organization_id', orgId)
    .eq('ordine_id', ordineId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  return { tipo: data.tipo, ora_inizio: String(data.ora_inizio).slice(0, 5), ora_fine: String(data.ora_fine).slice(0, 5) }
}

export async function createOrdine(input: OrdineInput): Promise<string> {
  controllaCalendario(input)
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { righe, calendario, ...testata } = input
  const { data, error } = await supabase
    .from('ordini_fornitore')
    .insert({
      ...testata,
      riferimento_libero: testata.commessa_id ? null : (testata.riferimento_libero?.trim() || null),
      numero_ordine: normalizzaNumeroOrdine(testata.numero_ordine),
      organization_id: orgId,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Errore creazione ordine')
  await salvaRighe(data.id, orgId, righe)
  if (calendario !== undefined) {
    await sincronizzaEventoOrdine(data.id, orgId, { ...input, calendario })
    revalidatePath('/calendario')
    revalidatePath('/produzione/calendario')
  }
  revalidatePath('/produzione', 'layout')
  return data.id
}

export async function updateOrdine(id: string, input: OrdineInput): Promise<void> {
  controllaCalendario(input)
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { righe, calendario, ...testata } = input
  const { error } = await supabase
    .from('ordini_fornitore')
    .update({
      ...testata,
      riferimento_libero: testata.commessa_id ? null : (testata.riferimento_libero?.trim() || null),
      numero_ordine: normalizzaNumeroOrdine(testata.numero_ordine),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  await salvaRighe(id, orgId, righe)
  if (calendario !== undefined) {
    await sincronizzaEventoOrdine(id, orgId, { ...input, calendario })
    revalidatePath('/calendario')
    revalidatePath('/produzione/calendario')
  }
  revalidatePath('/produzione', 'layout')
}

export async function setStatoOrdine(id: string, stato: StatoOrdine): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('ordini_fornitore')
    .update({ stato, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalidatePath('/produzione', 'layout')
}

export async function deleteOrdine(id: string): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  // Il vincolo sugli eventi mette ordine_id a NULL: l'arrivo previsto resterebbe
  // in calendario senza piu' ordine. Si toglie prima.
  const { error: errEventi } = await supabase
    .from('eventi_calendario').delete().eq('organization_id', orgId).eq('ordine_id', id)
  if (errEventi) throw new Error(errEventi.message)
  const { error } = await supabase
    .from('ordini_fornitore')
    .delete()
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalidatePath('/produzione', 'layout')
}

/** Archivia / ripristina una commessa (usato dal lato Produzione). */
export async function setArchiviataCommessa(commessaId: string, archiviata: boolean): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('commesse')
    .update({ archiviata })
    .eq('id', commessaId)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalidatePath('/produzione', 'layout')
}

/**
 * I numeri del pallino accanto a "Produzione" nel menu: arrivi in ritardo
 * (rosso) e conferme d'ordine da firmare (arancione), di tutti gli ordini:
 * commesse e magazzino. Il cruscotto li mostra tutti, quindi i numeri tornano.
 * Non lancia mai: un errore qui non deve rompere il layout di tutta l'app.
 */
export async function getAvvisiProduzione(): Promise<{ ritardi: number; daFirmare: number }> {
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data: conferme } = await supabase
      .from('file_fornitore_ordine')
      .select('ordine_id')
      .eq('organization_id', orgId)
      .eq('stato', 'da_firmare')
    const ordiniConferme = [...new Set((conferme ?? []).map((c) => c.ordine_id as string))]

    const [ritardi, ordiniValidi] = await Promise.all([
      // Tutti gli ordini in ritardo: commesse, magazzino e nominativi liberi
      supabase
        .from('ordini_fornitore')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .not('stato', 'in', '(arrivato,annullato)')
        .lt('data_consegna_prevista', oggiLocaleISO())
        .then((r) => r.count ?? 0),
      // Come getConfermeDaFirmare: le conferme di ordini annullati non contano
      ordiniConferme.length
        ? supabase
            .from('ordini_fornitore')
            .select('id')
            .eq('organization_id', orgId)
            .in('id', ordiniConferme)
            .neq('stato', 'annullato')
            .then((r) => new Set((r.data ?? []).map((o) => o.id as string)))
        : Promise.resolve(new Set<string>()),
    ])

    const daFirmare = (conferme ?? []).filter((c) => ordiniValidi.has(c.ordine_id as string)).length
    return { ritardi, daFirmare }
  } catch {
    return { ritardi: 0, daFirmare: 0 }
  }
}
