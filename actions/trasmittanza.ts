'use server'

// Certificati di trasmittanza dal rilievo (spec 2026-12-17-certificati-trasmittanza-design.md).
// Legge le voci FP del rilievo, le strutture, gli accostamenti, le sezioni dei profili e i dati
// termici copiati da FP PRO, e calcola l'Uw con il motore puro di lib/fppro/trasmittanza.
import { createClient } from '@/lib/supabase/server'
import { getOrgId } from '@/lib/auth'
import { requireAccesso } from '@/lib/permessi'
import { selectAll } from '@/lib/supabase/paginate'
import { inLista } from '@/lib/fppro/in-lista'
import type { NodoStruttura } from '@/lib/fppro/strutture-xml'
import type { VarianteAccostamenti } from '@/lib/fppro/calcolo/accostamenti'
import { alberoDellaVoce, codiceDaDxf } from '@/lib/fppro/calcolo/voce'
import { motivoVoceNonCalcolabile } from '@/lib/fppro/calcolo/trasferimento'
import type { SezioneProfilo } from '@/lib/fppro/dxf-sezione'
import { areeVoce } from '@/lib/fppro/trasmittanza/aree'
import { valoreNod, type CoppiaNod } from '@/lib/fppro/nod'
import { parametriVoce, type ParametriVetro, type RigaPsi } from '@/lib/fppro/trasmittanza/formula'
import type { RigaIncrocio } from '@/lib/fppro/trasmittanza/incroci'
import { leggiOverride, leggiParametri, normaComune, zonaDelCertificato, zonaProposta, type ParametriRilievoT } from '@/lib/fppro/trasmittanza/parametri'
import { eOscurante } from '@/lib/fppro/calcolo/oscuranti'
import { RIGA_COPPIE, type DizionarioCoppie } from '@/lib/fppro/calcolo/coppie'
import { applicaFermavetri, RIGA_FERMAVETRI, type RegoleFermavetri } from '@/lib/fppro/calcolo/fermavetri'
import { calcolaTrasmittanzaVoce, motiviStampa, type EsitoVoceTrasmittanza, type VoceRilievoT } from '@/lib/fppro/trasmittanza/voce'
import { STAMPA_CERTIFICATI_ATTIVA } from '@/lib/fppro/trasmittanza/stato'
import { creaFotografia, differenzeDaOggi, type FotografiaCertificati, type VoceDaFotografare } from '@/lib/fppro/trasmittanza/fotografia'
import { getSettings } from '@/actions/impostazioni'
import type { Zona } from '@/lib/fppro/trasmittanza/limiti'
import type { VoceFpDati } from '@/types/rilievo-fp'
import type { ClienteSnapshotRilievo } from '@/types/rilievo-veloce'

type Supabase = Awaited<ReturnType<typeof createClient>>
const messaggio = (e: unknown, riserva: string) => (e instanceof Error ? e.message : riserva)
const tuttiNodi = (nodi: NodoStruttura[]): NodoStruttura[] => nodi.flatMap(n => [n, ...tuttiNodi(n.figli)])
const RIEMPIMENTI = new Set([8510, 8500])

export interface VoceTrasmittanza extends VoceRilievoT {
  esito: EsitoVoceTrasmittanza | null
  /** Persiana o scuro: fuori dai certificati (fp diventa false) */
  oscurante?: boolean
  override: Partial<ParametriVetro> | null
  serie: string
  L: number
  H: number
  /** Parametri del vetro usati (rilievo + override della voce) */
  parametri: ParametriVetro | null
}

export interface DatiTrasmittanze {
  cliente: ClienteSnapshotRilievo
  parametri: ParametriRilievoT
  voci: VoceTrasmittanza[]
  zonaProposta: Zona | null
  /** Zona del certificato: scelta a mano o dal comune salvato (mai dalla sola scheda cliente) */
  zona: Zona | null
  stampa: { attiva: boolean; motivi: string[] }
  /** sincronizzato_at piu' recente dei dati termici usati (incroci, Psi) */
  sincronizzazione: string
}

interface RigaStruttura {
  id: string; nome: string; serie: string[]; errore: string | null; albero: NodoStruttura[]
  l_nominale: number | null; h_nominale: number | null
}
interface RigaVoce {
  id: string; ordine: number; voce: string | null; quantita: number
  fp: VoceFpDati | null; grafico: unknown; trasmittanza: unknown
}

async function tuttiDaTabella<T>(supabase: Supabase, orgId: string, tabella: string, colonne: string): Promise<T[]> {
  return selectAll<T>((a, b) =>
    supabase.from(tabella).select(colonne).eq('organization_id', orgId).eq('presente', true).order('fp_id')
      .range(a, b) as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>)
}

/** Calcolo di tutte le voci del rilievo: la pagina e l'emissione dei certificati usano questo. */
async function caricaTrasmittanze(supabase: Supabase, orgId: string, rilievoId: string): Promise<DatiTrasmittanze | { errore: string }> {
  const { data: rilievo, error } = await supabase.from('rilievi_veloci').select('id, cliente_snapshot, trasmittanza')
    .eq('organization_id', orgId).eq('id', rilievoId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!rilievo) return { errore: 'Rilievo non trovato' }
  const cliente = rilievo.cliente_snapshot as ClienteSnapshotRilievo
  const parametri = leggiParametri(rilievo.trasmittanza)

  const { data: voci, error: eVoci } = await supabase.from('rilievo_veloce_voci')
    .select('id, ordine, voce, quantita, fp, grafico, trasmittanza').eq('organization_id', orgId).eq('rilievo_id', rilievoId).order('ordine')
  if (eVoci) throw new Error(eVoci.message)
  const righe = (voci ?? []) as RigaVoce[]
  const vociFp = righe.filter(v => v.fp)

  const strutture = await inLista<RigaStruttura>(supabase, orgId, 'fp_strutture',
    'id, nome, serie, errore, albero, l_nominale, h_nominale', 'id', vociFp.map(v => v.fp!.strutturaId), 'id')
  const perStruttura = new Map(strutture.map(s => [s.id, s]))
  const accostamenti = new Map<string, VarianteAccostamenti[]>()
  // Con le varianti delle strutture arriva anche il dizionario delle coppie (riga #coppie del ponte).
  let dizionarioCoppie: DizionarioCoppie | null = null
  // e le regole dei fermavetri secondo lo spessore del vetro (riga #fermavetri).
  let regoleFermavetri: RegoleFermavetri | null = null
  for (const r of await inLista<{ nome: string; profili: string; nodi: VarianteAccostamenti['nodi'] }>(supabase, orgId, 'fp_accostamenti',
    'id, nome, profili, nodi', 'nome', [...strutture.map(s => s.nome), RIGA_COPPIE, RIGA_FERMAVETRI], 'id')) {
    if (r.nome === RIGA_COPPIE) { dizionarioCoppie = r.nodi as unknown as DizionarioCoppie; continue }
    if (r.nome === RIGA_FERMAVETRI) { regoleFermavetri = r.nodi as unknown as RegoleFermavetri; continue }
    accostamenti.set(r.nome, [...(accostamenti.get(r.nome) ?? []), { profili: r.profili, nodi: r.nodi }])
  }

  // Spessori dei vetri scelti in cantiere: decidono il fermavetro come in FP PRO.
  const codiciVetri = [...new Set(vociFp.flatMap(v => Object.values(v.fp!.vetri ?? {}).map(x => x.codice)))]
  const spessori: Record<string, number> = Object.fromEntries(
    (await inLista<{ codice: string; spessore: number | null }>(supabase, orgId, 'fp_vetri', 'fp_id, codice, spessore', 'codice', codiciVetri, 'fp_id'))
      .filter(r => Number(r.spessore) > 0).map(r => [r.codice.toUpperCase(), Number(r.spessore)]))
  const vetriDi = (fp: NonNullable<RigaVoce['fp']>) => Object.fromEntries(Object.entries(fp.vetri ?? {}).map(([k, x]) => [k, x.codice]))
  const alberoVoce = (s: RigaStruttura, fp: NonNullable<RigaVoce['fp']>) =>
    applicaFermavetri(alberoDellaVoce({ albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined }), vetriDi(fp), spessori, regoleFermavetri)

  // Codici dei profili (anche telai e anta scelti in cantiere) con la loro serie, e vetri usati.
  const codici = new Set<string>()
  const vetriUsati = new Set<string>()
  // Profili come secondo elemento delle coppie NOD profilo + profilo (anta accostata a telaio o divisione)
  const profiliUsati = new Set<string>()
  for (const v of vociFp) {
    const s = perStruttura.get(v.fp!.strutturaId)
    if (!s || s.errore) continue
    for (const n of tuttiNodi(alberoVoce(s, v.fp!))) {
      for (const p of n.pezzi) {
        if (p.dxf && !RIEMPIMENTI.has(p.tipo)) { codici.add(codiceDaDxf(p.dxf).toUpperCase()); profiliUsati.add(p.dxf.toUpperCase()) }
        else if (p.dxf) vetriUsati.add(p.dxf.toUpperCase())
      }
    }
    for (const x of Object.values(v.fp!.vetri ?? {})) vetriUsati.add(`GLASSES\\${x.codice}.DXF`.toUpperCase())
  }
  // Coppie dei NOD di FP PRO: profilo + vetro (luce, Ag e Lg come FP) e profilo + profilo (accostamenti
  // delle combinazioni mai calcolate). Solo i vetri e i profili delle voci.
  const righeNod = (await inLista<{ profilo: string; riempimento: string; valori: (number | string)[] }>(supabase, orgId, 'fp_nod_riempimenti',
    'id, profilo, riempimento, valori', 'riempimento', [...vetriUsati, ...profiliUsati], 'id'))
    .flatMap(r => r.valori.map((v): CoppiaNod => ({ profilo: r.profilo, riempimento: r.riempimento, valore: Number(v) })))
  const nod = (profilo: string, riempimento: string) => valoreNod(righeNod, profilo, riempimento)
  const sezioni = new Map((await inLista<{ codice: string; vista: number | null; aletta: number | null }>(supabase, orgId, 'fp_profili_sezioni',
    'fp_id, codice, vista, aletta', 'codice', [...codici])).map(s => [s.codice.trim().toUpperCase(), s]))
  const sezione = (codice: string): SezioneProfilo | null => {
    const s = sezioni.get(codice.trim().toUpperCase())
    return s && Number(s.vista) > 0 ? { vista: Number(s.vista), aletta: Number(s.aletta ?? 0) } : null
  }

  const serie = await tuttiDaTabella<{ nome: string; materiale: string | null }>(supabase, orgId, 'fp_serie', 'fp_id, nome, materiale:dati->>idmateriale')
  const materialeDi = new Map(serie.map(s => [s.nome.trim().toUpperCase(), s.materiale === null ? null : Number(s.materiale)]))
  const incroci = await tuttiDaTabella<RigaIncrocio & { sincronizzato_at: string }>(supabase, orgId, 'fp_trasmittanze_incroci',
    'fp_id, uf, profili, binario, sincronizzato_at')
  const psi = await tuttiDaTabella<RigaPsi & { sincronizzato_at: string }>(supabase, orgId, 'fp_psi_vetri',
    'fp_id, materiale, basso_emissivo, canalina_calda, psi, sincronizzato_at')
  const sincronizzazione = [...incroci, ...psi].map(r => r.sincronizzato_at).sort().at(-1) ?? ''
  const ufNum = incroci.map(r => ({ ...r, uf: r.uf === null ? null : Number(r.uf) }))
  const psiNum = psi.map(r => ({ ...r, psi: Number(r.psi) }))

  const risultato: VoceTrasmittanza[] = righe.map((v, i) => {
    const override = leggiOverride(v.trasmittanza)
    const base = {
      id: v.id, numero: i + 1, quantita: v.quantita || 1, fp: Boolean(v.fp), override,
      descrizione: [v.voce, v.fp?.nome].filter(Boolean).join(' · ') || `Voce ${i + 1}`,
      serie: '', L: v.fp?.larghezza ?? 0, H: v.fp?.altezza ?? 0, parametri: null as ParametriVetro | null,
    }
    if (!v.fp) return { ...base, esito: null }
    const fp = v.fp
    const s = perStruttura.get(fp.strutturaId)
    const parametriVetro = parametriVoce(parametri, override)
    if (s && !s.errore && eOscurante(s.albero)) return { ...base, fp: false, oscurante: true, esito: null }
    const nonCalcolabile = motivoVoceNonCalcolabile(s, fp)
    if (nonCalcolabile || !s) return { ...base, parametri: parametriVetro, esito: { ok: false, motivi: [nonCalcolabile ?? 'Struttura non trovata in FP PRO'] } }
    const albero = alberoVoce(s, fp)
    const serieDi = new Map<string, string>()
    for (const n of tuttiNodi(albero)) for (const p of n.pezzi) if (p.dxf && p.serie) serieDi.set(codiceDaDxf(p.dxf).toUpperCase(), p.serie)
    const nomeSerie = s.serie[0] ?? ''
    const aree = areeVoce({
      albero: s.albero, telai: fp.telai, anta: fp.anta ?? undefined,
      L: fp.larghezza!, H: fp.altezza!, L0: s.l_nominale ?? fp.larghezza!, H0: s.h_nominale ?? fp.altezza!,
      quote: fp.quote ?? {}, accostamenti: accostamenti.get(s.nome) ?? [],
      pannelliScelti: Object.fromEntries(Object.entries(fp.pannelli ?? {}).map(([k, x]) => [k, x.codice])),
      vetriScelti: vetriDi(fp),
      ...(dizionarioCoppie ? { coppie: { dizionario: dizionarioCoppie, nodProfili: nod } } : {}),
      ...(regoleFermavetri ? { fermavetri: { regole: regoleFermavetri, spessori } } : {}),
    }, sezione, nod)
    const esito = calcolaTrasmittanzaVoce({
      aree, serieDi: c => serieDi.get(c.toUpperCase()) ?? null,
      materiale: materialeDi.get(nomeSerie.trim().toUpperCase()) ?? null,
      parametri: parametriVetro, incroci: ufNum, psi: psiNum,
    })
    return { ...base, serie: s.serie.join(', '), parametri: parametriVetro, esito }
  })

  const comuneCercato = parametri.comune ?? cliente.citta ?? null
  let proposta: Zona | null = null
  if (comuneCercato) {
    // Prime lettere senza accenti (FP scrive "FORLI'"): poche righe, il confronto vero lo fa zonaProposta.
    const prefisso = normaComune(comuneCercato).replace(/[^a-z]/g, '').slice(0, 3)
    if (prefisso.length > 0) {
      const comuni = await selectAll<{ comune: string | null; zona: string | null }>((a, b) =>
        supabase.from('fp_comuni_zone').select('comune, zona').eq('organization_id', orgId).eq('presente', true)
          .ilike('comune', `${prefisso}%`).order('fp_id').range(a, b) as unknown as PromiseLike<{ data: { comune: string | null; zona: string | null }[] | null; error: { message: string } | null }>)
      proposta = zonaProposta(comuni, comuneCercato)
    }
  }
  const esiti = risultato.filter(v => v.fp).map(v => v.esito!)
  const zona = zonaDelCertificato(parametri, proposta)
  return {
    cliente, parametri, voci: risultato, zonaProposta: proposta, zona, sincronizzazione,
    stampa: { attiva: STAMPA_CERTIFICATI_ATTIVA, motivi: motiviStampa({ ...parametri, zona: zona ?? undefined }, esiti, STAMPA_CERTIFICATI_ATTIVA) },
  }
}

export async function getTrasmittanzeRilievo(rilievoId: string): Promise<DatiTrasmittanze | { errore: string }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    return await caricaTrasmittanze(supabase, orgId, rilievoId)
  } catch (e) {
    return { errore: messaggio(e, 'Trasmittanze non disponibili') }
  }
}

/** Ug, basso emissivo, canalina calda, comune e zona del rilievo (colonna rilievi_veloci.trasmittanza). */
export async function salvaParametriTrasmittanza(rilievoId: string, p: ParametriRilievoT): Promise<{ ok: true } | { errore: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const puliti = leggiParametri(p)
    const { data, error } = await supabase.from('rilievi_veloci')
      .update({ trasmittanza: Object.keys(puliti).length > 0 ? puliti : null })
      .eq('organization_id', orgId).eq('id', rilievoId).select('id')
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) return { errore: 'Rilievo non trovato' }
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Parametri non salvati') }
  }
}

/**
 * Vetro diverso su una voce. Scrive solo la colonna trasmittanza, senza toccare updated_at: la voce
 * non risulta cambiata per il telefono, e l'invio dal telefono (che non manda questa colonna) non la azzera.
 */
export async function salvaTrasmittanzaVoce(voceId: string, p: Partial<ParametriVetro> | null): Promise<{ ok: true } | { errore: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const { data, error } = await supabase.from('rilievo_veloce_voci')
      .update({ trasmittanza: p ? leggiOverride(p) : null })
      .eq('organization_id', orgId).eq('id', voceId).select('id')
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) return { errore: 'Voce non trovata' }
    return { ok: true }
  } catch (e) {
    return { errore: messaggio(e, 'Vetro della voce non salvato') }
  }
}

/**
 * Emette i certificati: ricalcola, rifiuta se qualcosa blocca la stampa, salva la fotografia.
 * La stampa legge poi solo la fotografia.
 */
export async function emettiCertificati(rilievoId: string): Promise<{ id: string } | { errore: string }> {
  await requireAccesso('rilievo', 'scrittura')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    const dati = await caricaTrasmittanze(supabase, orgId, rilievoId)
    if ('errore' in dati) return dati
    if (dati.stampa.motivi.length > 0) return { errore: dati.stampa.motivi.join('. ') }
    const zona = dati.zona
    if (!zona) return { errore: 'Manca la zona climatica' }
    const voci: VoceDaFotografare[] = []
    for (const v of dati.voci) {
      if (!v.fp) continue
      if (!v.esito?.ok || !v.parametri) return { errore: `Voce ${v.numero} non calcolabile` }
      voci.push({ voceId: v.id, numero: v.numero, descrizione: v.descrizione, serie: v.serie, L: v.L, H: v.H, quantita: v.quantita, esito: v.esito, parametri: v.parametri })
    }
    const impostazioni = await getSettings()
    const fotografia = creaFotografia({
      creato: new Date().toISOString(), cliente: dati.cliente,
      comune: dati.parametri.comune ?? dati.cliente.citta ?? '', zona,
      azienda: {
        ragioneSociale: impostazioni?.denominazione ?? '', indirizzo: impostazioni?.indirizzo ?? '',
        piva: impostazioni?.piva ?? '', logo: impostazioni?.logo_url ?? null,
      },
      voci, sincronizzazione: dati.sincronizzazione,
    })
    const { data: utente } = await supabase.auth.getUser()
    const { data, error } = await supabase.from('rilievo_certificati_trasmittanza')
      .insert({ organization_id: orgId, rilievo_id: rilievoId, creato_da: utente.user?.id ?? null, dati: fotografia })
      .select('id').single()
    if (error) throw new Error(error.message)
    return { id: data.id as string }
  } catch (e) {
    return { errore: messaggio(e, 'Certificati non emessi') }
  }
}

/**
 * Certificato salvato (id, oppure l'ultimo del rilievo) con le differenze rispetto a un ricalcolo di oggi:
 * il documento resta quello stampato, l'avviso dice solo che oggi uscirebbe diverso.
 */
export async function getCertificato(p: { id?: string; rilievoId: string }): Promise<{ id: string; fotografia: FotografiaCertificati; differenze: string[] } | { errore: string }> {
  await requireAccesso('rilievo')
  try {
    const supabase = await createClient()
    const orgId = await getOrgId()
    let q = supabase.from('rilievo_certificati_trasmittanza').select('id, dati').eq('organization_id', orgId).eq('rilievo_id', p.rilievoId)
    if (p.id) q = q.eq('id', p.id)
    const { data, error } = await q.order('creato_at', { ascending: false }).limit(1).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return { errore: 'Nessun certificato emesso per questo rilievo' }
    const fotografia = data.dati as FotografiaCertificati
    let differenze: string[] = []
    try {
      const oggi = await caricaTrasmittanze(supabase, orgId, p.rilievoId)
      if ('errore' in oggi) differenze = [`Ricalcolo di oggi non riuscito (${oggi.errore}): impossibile confrontare`]
      else differenze = differenzeDaOggi(fotografia, oggi.voci.filter(v => v.esito).map(v => ({ voceId: v.id, numero: v.numero, esito: v.esito! })))
    } catch {
      differenze = ['Ricalcolo di oggi non riuscito: impossibile confrontare']
    }
    return { id: data.id as string, fotografia, differenze }
  } catch (e) {
    return { errore: messaggio(e, 'Certificato non disponibile') }
  }
}
