'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { getOrgId } from '@/lib/auth'
import { getMyPermissions } from '@/lib/permessi'
import { aggiungiGiorni } from '@/lib/calendario'
import type {
  LineaCredito, LineaCreditoInput,
  AnticipoFattura, AnticipoFatturaInput,
  OpzioneCommessa, AccontoSelezionabile,
} from '@/types/commessa'

function revalida() {
  revalidatePath('/impostazioni')
  revalidatePath('/commesse', 'layout')
}

// ── Linee di credito (il plafond, e basta) ──────────────────────────────────
export async function getLineeCredito(): Promise<LineaCredito[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data, error } = await supabase
    .from('linee_credito')
    .select('*')
    .eq('organization_id', orgId)
    .order('ordine', { ascending: true })
    .order('nome', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []).map((l) => ({ ...l, accordato: Number(l.accordato) || 0 })) as LineaCredito[]
}

export async function createLineaCredito(input: LineaCreditoInput): Promise<{ id: string }> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data, error } = await supabase
    .from('linee_credito')
    .insert({
      nome: input.nome.trim(),
      tipo: input.tipo,
      accordato: input.accordato,
      iban: input.iban?.replace(/\s+/g, '').toUpperCase() || null,
      organization_id: orgId,
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  revalida()
  return { id: data.id }
}

export async function updateLineaCredito(id: string, input: LineaCreditoInput): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('linee_credito')
    .update({
      nome: input.nome.trim(),
      tipo: input.tipo,
      accordato: input.accordato,
      ...(input.iban !== undefined ? { iban: input.iban?.replace(/\s+/g, '').toUpperCase() || null } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalida()
}

// Attenzione: ON DELETE CASCADE porta via anche gli anticipi della linea.
// Chi chiama deve averlo detto all'utente e mostrato quanti sono.
export async function deleteLineaCredito(id: string): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('linee_credito')
    .delete()
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalida()
}

// ── Anticipi fattura ────────────────────────────────────────────────────────
// Restituisce anche i rimborsati: servono all'interruttore "mostra i rimborsati"
// nei Calcoli. È `riepilogoBanche` a escluderli dai conti.
export async function getAnticipi(): Promise<AnticipoFattura[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const [
    { data, error },
    { data: legami, error: errLegami },
    { data: legamiAcconti, error: errAcconti },
  ] = await Promise.all([
    supabase
      .from('anticipi_fattura')
      .select('*')
      .eq('organization_id', orgId)
      .order('data_scadenza', { ascending: true, nullsFirst: false }),
    supabase
      .from('anticipi_commesse')
      .select('anticipo_id, commessa_id')
      .eq('organization_id', orgId),
    supabase
      .from('anticipi_acconti')
      .select('anticipo_id, acconto_id')
      .eq('organization_id', orgId),
  ])
  if (error) throw new Error(error.message)
  if (errLegami) throw new Error(errLegami.message)
  if (errAcconti) throw new Error(errAcconti.message)

  // Gli importi degli acconti trattenuti: si leggono solo quelli collegati, non tutti.
  const idsAcconti = (legamiAcconti ?? []).map((l) => l.acconto_id)
  const importoAcconto = new Map<string, number>()
  if (idsAcconti.length > 0) {
    const { data: acconti, error: errImporti } = await supabase
      .from('acconti_commessa')
      .select('id, importo')
      .eq('organization_id', orgId)
      .in('id', idsAcconti)
    if (errImporti) throw new Error(errImporti.message)
    for (const a of acconti ?? []) importoAcconto.set(a.id, Number(a.importo) || 0)
  }

  const accontiPerAnticipo = new Map<string, string[]>()
  const scalatoPerAnticipo = new Map<string, number>()
  for (const l of legamiAcconti ?? []) {
    const list = accontiPerAnticipo.get(l.anticipo_id) ?? []
    list.push(l.acconto_id)
    accontiPerAnticipo.set(l.anticipo_id, list)
    scalatoPerAnticipo.set(
      l.anticipo_id,
      (scalatoPerAnticipo.get(l.anticipo_id) ?? 0) + (importoAcconto.get(l.acconto_id) ?? 0),
    )
  }

  const commessePerAnticipo = new Map<string, string[]>()
  for (const l of legami ?? []) {
    const list = commessePerAnticipo.get(l.anticipo_id) ?? []
    list.push(l.commessa_id)
    commessePerAnticipo.set(l.anticipo_id, list)
  }

  return (data ?? []).map((a) => ({
    ...a,
    importo: Number(a.importo) || 0,
    commesse_ids: commessePerAnticipo.get(a.id) ?? [],
    acconti_ids: accontiPerAnticipo.get(a.id) ?? [],
    rientrato_libero: Number(a.rientrato_libero) || 0,
    // Il rientro scritto a mano esiste solo sugli anticipi liberi: si somma agli
    // acconti trattenuti, che su quelli sono per forza zero.
    scalato: (scalatoPerAnticipo.get(a.id) ?? 0) + (Number(a.rientrato_libero) || 0),
  })) as AnticipoFattura[]
}

/**
 * Riscrive i legami di un anticipo con le sue commesse: cancella e reinserisce.
 * Sono poche righe per anticipo e non c'è niente da conservare in quelle vecchie,
 * quindi il diff non vale la complessità.
 */
async function salvaLegamiCommesse(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  anticipoId: string,
  commesseIds: string[],
): Promise<void> {
  const { error: errDel } = await supabase
    .from('anticipi_commesse')
    .delete()
    .eq('anticipo_id', anticipoId)
    .eq('organization_id', orgId)
  if (errDel) throw new Error(errDel.message)

  const unici = [...new Set(commesseIds.filter(Boolean))]
  if (unici.length === 0) return

  const { error: errIns } = await supabase
    .from('anticipi_commesse')
    .insert(unici.map((commessa_id) => ({
      anticipo_id: anticipoId,
      commessa_id,
      organization_id: orgId,
    })))
  if (errIns) throw new Error(errIns.message)
}

/**
 * Riscrive gli acconti trattenuti dalla banca per questo anticipo.
 * Un acconto rientra su un solo anticipo: la chiave primaria di `anticipi_acconti`
 * è il solo `acconto_id`, quindi provare a rubarlo a un altro anticipo fallisce —
 * ed è giusto che fallisca, perché gli stessi soldi non possono rientrare due volte.
 */
async function salvaLegamiAcconti(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  anticipoId: string,
  accontiIds: string[],
): Promise<void> {
  const { error: errDel } = await supabase
    .from('anticipi_acconti')
    .delete()
    .eq('anticipo_id', anticipoId)
    .eq('organization_id', orgId)
  if (errDel) throw new Error(errDel.message)

  const unici = [...new Set(accontiIds.filter(Boolean))]
  if (unici.length === 0) return

  const { error: errIns } = await supabase
    .from('anticipi_acconti')
    .insert(unici.map((acconto_id) => ({
      acconto_id,
      anticipo_id: anticipoId,
      organization_id: orgId,
    })))
  if (errIns) throw new Error(errIns.message)
}

// Il rientro scritto a mano vale solo per l'anticipo libero: con delle commesse
// collegate il rientro viene dagli acconti trattenuti, e contarli entrambi lo
// farebbe scalare due volte.
function rientroLibero(input: AnticipoFatturaInput): number {
  if (input.commesse_ids.length > 0) return 0
  return Math.max(0, Number(input.rientrato_libero) || 0)
}

export async function createAnticipo(input: AnticipoFatturaInput): Promise<{ id: string }> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data, error } = await supabase
    .from('anticipi_fattura')
    .insert({
      linea_id: input.linea_id,
      descrizione: input.descrizione.trim(),
      importo: input.importo,
      rientrato_libero: rientroLibero(input),
      data_erogazione: input.data_erogazione,
      data_scadenza: input.data_scadenza,
      organization_id: orgId,
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  await salvaLegamiCommesse(supabase, orgId, data.id, input.commesse_ids)
  await salvaLegamiAcconti(supabase, orgId, data.id, input.acconti_ids)
  revalida()
  return { id: data.id }
}

export async function updateAnticipo(id: string, input: AnticipoFatturaInput): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { error } = await supabase
    .from('anticipi_fattura')
    .update({
      linea_id: input.linea_id,
      descrizione: input.descrizione.trim(),
      importo: input.importo,
      rientrato_libero: rientroLibero(input),
      data_erogazione: input.data_erogazione,
      data_scadenza: input.data_scadenza,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  await salvaLegamiCommesse(supabase, orgId, id, input.commesse_ids)
  await salvaLegamiAcconti(supabase, orgId, id, input.acconti_ids)
  revalida()
}

// La chiusura è sempre una decisione dell'utente: il software non chiude mai da solo.
export async function setAnticipoRimborsato(id: string, rimborsato: boolean): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())
  const { error } = await supabase
    .from('anticipi_fattura')
    .update({
      rimborsato,
      rimborsato_at: rimborsato ? oggi : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  revalida()
}

export async function deleteAnticipo(id: string): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  // Senza anticipo la distinta resterebbe un file che nessuno puo' aprire.
  const { data: prima } = await supabase
    .from('anticipi_fattura')
    .select('distinta_path')
    .eq('id', id)
    .eq('organization_id', orgId)
    .maybeSingle()
  const { error } = await supabase
    .from('anticipi_fattura')
    .delete()
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  if (prima?.distinta_path) await supabase.storage.from(BUCKET_DISTINTE).remove([prima.distinta_path])
  revalida()
}

// ── Distinta della banca allegata all'anticipo ──────────────────────────────
// Il PDF lo carica il browser (lib/distinta-upload.ts); qui si registra il
// percorso. Spuntare "rimborsato" non tocca mai il file.

const BUCKET_DISTINTE = 'commesse-docs'

export async function setDistintaAnticipo(id: string, path: string): Promise<void> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  // Il percorso deve stare nella cartella dell'organizzazione e di questo anticipo.
  if (!path.startsWith(`${orgId}/anticipi/${id}/`)) throw new Error('Percorso della distinta non valido')
  const { data: prima, error: errPrima } = await supabase
    .from('anticipi_fattura')
    .select('distinta_path')
    .eq('id', id)
    .eq('organization_id', orgId)
    .single()
  if (errPrima) throw new Error(errPrima.message)
  const { error } = await supabase
    .from('anticipi_fattura')
    .update({ distinta_path: path, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('organization_id', orgId)
  if (error) throw new Error(error.message)
  if (prima.distinta_path && prima.distinta_path !== path) {
    await supabase.storage.from(BUCKET_DISTINTE).remove([prima.distinta_path])
  }
  revalida()
}

// Ripiego del caricamento dal browser (su iOS/Android il client puo' non avere la
// sessione). Le distinte pesano pochi KB: il limite ~4,5 MB di Vercel non pesa.
export async function caricaDistintaDalServer(fd: FormData): Promise<string> {
  const file = fd.get('file')
  const anticipoId = String(fd.get('anticipoId') ?? '')
  if (!(file instanceof Blob) || !anticipoId) throw new Error('Distinta mancante')
  const supabase = await createClient()
  const orgId = await getOrgId()
  const path = `${orgId}/anticipi/${anticipoId}/${Date.now()}.pdf`
  const { error } = await supabase.storage
    .from(BUCKET_DISTINTE)
    .upload(path, file, { contentType: 'application/pdf' })
  if (error) throw new Error('Caricamento della distinta non riuscito')
  return path
}

export async function getDistintaSignedUrl(id: string): Promise<string | null> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data } = await supabase
    .from('anticipi_fattura')
    .select('distinta_path')
    .eq('id', id)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!data?.distinta_path) return null
  const { data: firmato } = await supabase.storage
    .from(BUCKET_DISTINTE)
    .createSignedUrl(data.distinta_path, 3600)
  return firmato?.signedUrl ?? null
}

// Le commesse a cui e' collegata la fattura anticipata (da Fatture in Cloud).
// Vuoto se la fattura non c'e' o non e' legata a nessuna commessa.
export async function getCommessePerFattura(numero: string, anno: number): Promise<string[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const { data: fatture, error } = await supabase
    .from('fatture_emesse')
    .select('fic_id')
    .eq('organization_id', orgId)
    .eq('tipo', 'fattura')
    .eq('numero', numero)
    .gte('data', `${anno}-01-01`)
    .lte('data', `${anno}-12-31`)
  if (error) throw new Error(error.message)
  const ficIds = (fatture ?? []).map((f) => f.fic_id)
  if (ficIds.length === 0) return []
  const { data: legami, error: errLegami } = await supabase
    .from('commesse_fatture')
    .select('commessa_id')
    .eq('organization_id', orgId)
    .eq('tipo_documento', 'fattura')
    .in('fic_documento_id', ficIds)
  if (errLegami) throw new Error(errLegami.message)
  return [...new Set((legami ?? []).map((l) => l.commessa_id))]
}

// ── Commesse collegabili a un anticipo ──────────────────────────────────────
// Serve a due cose insieme: l'elenco del dialog e il residuo mostrato accanto
// all'anticipo. Una query sola, nessuna duplicazione della formula del residuo.
export async function getCommessePerAnticipo(): Promise<OpzioneCommessa[]> {
  const supabase = await createClient()
  const orgId = await getOrgId()
  const [{ data: commesse, error: e1 }, { data: acconti, error: e2 }] = await Promise.all([
    supabase
      .from('commesse')
      .select('id, numero_commessa, cliente_nome, totale')
      .eq('organization_id', orgId)
      // Saldo zero per costruzione: non c'e' niente da anticipare.
      .eq('anonima', false)
      .order('numero_commessa', { ascending: false }),
    supabase
      .from('acconti_commessa')
      .select('commessa_id, importo')
      .eq('organization_id', orgId),
  ])
  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)

  const incassato = new Map<string, number>()
  for (const a of acconti ?? []) {
    incassato.set(a.commessa_id, (incassato.get(a.commessa_id) ?? 0) + (Number(a.importo) || 0))
  }

  return (commesse ?? []).map((c) => ({
    id: c.id,
    etichetta: `${c.numero_commessa} — ${c.cliente_nome ?? ''}`.trim(),
    // Stesso floor a zero del riepilogo crediti: una commessa incassata in eccesso
    // vale zero, non un numero negativo.
    residuo: Math.max(0, (Number(c.totale) || 0) - (incassato.get(c.id) ?? 0)),
  }))
}

// ── Acconti selezionabili per un anticipo ───────────────────────────────────
// Gli acconti già incassati sulle commesse collegate: da qui si spuntano quelli che
// la banca ha trattenuto per rientrare. Si carica su richiesta, quando nel dialog
// cambiano le commesse: caricarli tutti in pagina vorrebbe dire portarsi dietro anni
// di incassi per niente.
export async function getAccontiPerCommesse(
  commesseIds: string[],
): Promise<AccontoSelezionabile[]> {
  const ids = [...new Set(commesseIds.filter(Boolean))]
  if (ids.length === 0) return []

  const supabase = await createClient()
  const orgId = await getOrgId()

  const [{ data: acconti, error }, { data: commesse, error: errCommesse }] = await Promise.all([
    supabase
      .from('acconti_commessa')
      .select('id, commessa_id, importo, data_pagamento, metodo_pagamento')
      .eq('organization_id', orgId)
      .in('commessa_id', ids)
      .order('data_pagamento', { ascending: false }),
    supabase
      .from('commesse')
      .select('id, numero_commessa, cliente_nome')
      .eq('organization_id', orgId)
      // La banca non anticipa una vendita eBay gia' incassata.
      .eq('anonima', false)
      .in('id', ids),
  ])
  if (error) throw new Error(error.message)
  if (errCommesse) throw new Error(errCommesse.message)

  const etichetta = new Map<string, string>()
  for (const c of commesse ?? []) {
    etichetta.set(c.id, `${c.numero_commessa} — ${c.cliente_nome ?? ''}`.trim())
  }

  // A quale anticipo è già stato assegnato ciascuno di questi acconti, se lo è.
  const assegnati = new Map<string, string>()
  const idsAcconti = (acconti ?? []).map((a) => a.id)
  if (idsAcconti.length > 0) {
    const { data: legami, error: errLegami } = await supabase
      .from('anticipi_acconti')
      .select('acconto_id, anticipo_id')
      .eq('organization_id', orgId)
      .in('acconto_id', idsAcconti)
    if (errLegami) throw new Error(errLegami.message)
    for (const l of legami ?? []) assegnati.set(l.acconto_id, l.anticipo_id)
  }

  return (acconti ?? [])
    // Un acconto senza etichetta appartiene a una vendita anonima, tolta sopra:
    // la banca non rientra su un incasso che non ha mai anticipato.
    .filter((a) => etichetta.has(a.commessa_id))
    .map((a) => ({
      id: a.id,
      commessa_id: a.commessa_id,
      etichettaCommessa: etichetta.get(a.commessa_id) ?? '',
      importo: Number(a.importo) || 0,
      data_pagamento: a.data_pagamento,
      metodo_pagamento: a.metodo_pagamento ?? '',
      anticipo_id: assegnati.get(a.id) ?? null,
    }))
}

// ── Anticipi in scadenza, per il riquadro in dashboard ──────────────────────
// Solo un promemoria: non tocca nessun totale. Il debito dell'anticipo resta
// contato una volta sola, nella riga "Banche" dei debiti — portarlo anche fra le
// scadenze lo farebbe pesare doppio, ed è la ragione per cui l'anticipo non
// genera una riga in `scadenze`.
export type AnticipoInScadenza = {
  id: string
  data_scadenza: string // 'YYYY-MM-DD'
  daRestituire: number
  etichetta: string
  scaduto: boolean
}

export async function getAnticipiInScadenza(giorni = 7): Promise<AnticipoInScadenza[]> {
  // Gli anticipi appartengono al modulo Commesse: chi non ce l'ha non li vede,
  // e il riquadro semplicemente non disegna la sezione.
  const { isAdmin, permessi } = await getMyPermissions()
  if (!isAdmin && permessi.commesse === 'nessuno') return []

  const supabase = await createClient()
  const orgId = await getOrgId()

  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())
  const limite = aggiungiGiorni(oggi, giorni)

  // Anche i già scaduti, non solo i prossimi: se la banca doveva rientrare la
  // settimana scorsa è ancora più utile averlo davanti entrando.
  const { data: righe, error } = await supabase
    .from('anticipi_fattura')
    .select('id, importo, descrizione, rientrato_libero, data_scadenza')
    .eq('organization_id', orgId)
    .eq('rimborsato', false)
    .not('data_scadenza', 'is', null)
    .lte('data_scadenza', limite)
    .order('data_scadenza', { ascending: true })
  if (error) throw new Error(error.message)
  if (!righe || righe.length === 0) return []

  const ids = righe.map((r) => r.id)

  const [{ data: legamiAcconti }, { data: legamiCommesse }] = await Promise.all([
    supabase
      .from('anticipi_acconti')
      .select('anticipo_id, acconto_id')
      .eq('organization_id', orgId)
      .in('anticipo_id', ids),
    supabase
      .from('anticipi_commesse')
      .select('anticipo_id, commessa_id')
      .eq('organization_id', orgId)
      .in('anticipo_id', ids),
  ])

  // Quanto è già rientrato: senza questo un anticipo quasi restituito
  // suonerebbe l'allarme per l'intero erogato.
  const idsAcconti = (legamiAcconti ?? []).map((l) => l.acconto_id)
  const importoAcconto = new Map<string, number>()
  if (idsAcconti.length > 0) {
    const { data: acconti } = await supabase
      .from('acconti_commessa')
      .select('id, importo')
      .eq('organization_id', orgId)
      .in('id', idsAcconti)
    for (const a of acconti ?? []) importoAcconto.set(a.id, Number(a.importo) || 0)
  }
  const scalato = new Map<string, number>()
  for (const l of legamiAcconti ?? []) {
    scalato.set(l.anticipo_id, (scalato.get(l.anticipo_id) ?? 0) + (importoAcconto.get(l.acconto_id) ?? 0))
  }

  const idsCommesse = [...new Set((legamiCommesse ?? []).map((l) => l.commessa_id))]
  const etichettaCommessa = new Map<string, string>()
  if (idsCommesse.length > 0) {
    const { data: commesse } = await supabase
      .from('commesse')
      .select('id, numero_commessa, cliente_nome')
      .eq('organization_id', orgId)
      .in('id', idsCommesse)
    for (const c of commesse ?? []) {
      etichettaCommessa.set(c.id, `${c.numero_commessa} — ${c.cliente_nome ?? ''}`.trim())
    }
  }
  const etichettePerAnticipo = new Map<string, string[]>()
  for (const l of legamiCommesse ?? []) {
    const et = etichettaCommessa.get(l.commessa_id)
    if (!et) continue
    const list = etichettePerAnticipo.get(l.anticipo_id) ?? []
    list.push(et)
    etichettePerAnticipo.set(l.anticipo_id, list)
  }

  return righe.flatMap((r) => {
    const rientrato = (scalato.get(r.id) ?? 0) + (Number(r.rientrato_libero) || 0)
    const daRestituire = Math.max(0, (Number(r.importo) || 0) - rientrato)
    // Niente da restituire, niente promemoria: resta solo da archiviarlo.
    if (daRestituire <= 0) return []
    const etichette = etichettePerAnticipo.get(r.id) ?? []
    return [{
      id: r.id,
      data_scadenza: r.data_scadenza as string,
      daRestituire,
      etichetta: etichette.length > 0 ? etichette.join(' + ') : (r.descrizione?.trim() || 'Anticipo fattura'),
      scaduto: (r.data_scadenza as string) < oggi,
    }]
  })
}
