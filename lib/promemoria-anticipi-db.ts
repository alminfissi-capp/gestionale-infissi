// Promemoria anticipi — lettura dati e invio. Usato dalle Server Action (client
// con RLS) e dal giro giornaliero (service role): per questo riceve il client e
// l'organizzazione invece di crearseli, e filtra sempre per organization_id.
import type { SupabaseClient } from '@supabase/supabase-js'
import { Resend } from 'resend'
import { selectAll } from '@/lib/supabase/paginate'
import { nomeCliente, trovaClientePerNome } from '@/lib/clienti-identita'
import { oggiRoma } from '@/lib/fic/stato-pagamento'
import { componiMessaggio, estraiFattura, type TipoPromemoria } from '@/lib/promemoria-anticipi'

export type InvioPromemoria = { tipo: TipoPromemoria; email: string; importo: number | null; inviato_at: string }

export type ContestoPromemoria = {
  anticipoId: string
  descrizione: string
  scadenza: string | null
  rimborsato: boolean
  attivi: boolean
  nome: string
  email: string | null
  /** Da dove vengono nome/email proposti, per dirlo nella finestra. */
  emailDaAnagrafica: boolean
  importo: number | null
  fonteImporto: 'fattura' | 'commesse' | null
  /** La fattura risulta tutta pagata su Fatture in Cloud: i promemoria non partono. */
  fatturaPagata: boolean
  /** Prima scadenza non pagata della fattura su FiC, per avvisare se diversa da quella dell'anticipo. */
  scadenzaFattura: string | null
  iban: string | null
  azienda: string
  telefonoAzienda: string | null
  emailAzienda: string | null
  oggi: string
  invii: InvioPromemoria[]
}

type ClienteRow = {
  tipo: 'privato' | 'azienda' | null
  ragione_sociale: string | null
  nome: string | null
  cognome: string | null
  email: string | null
  cf_piva: string | null
}

/** "DAVIDE PILLITTERI" -> "Davide Pillitteri"; i nomi gia' scritti con le minuscole restano come sono. */
function maiuscoleIniziali(s: string): string {
  if (s !== s.toUpperCase()) return s
  return s.toLowerCase().replace(/(^|[\s'.-])(\p{L})/gu, (_, sep: string, l: string) => sep + l.toUpperCase())
}

const normCodice = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toUpperCase()

export async function caricaContestoPromemoria(
  sb: SupabaseClient, orgId: string, anticipoId: string,
): Promise<ContestoPromemoria | null> {
  const { data: a } = await sb
    .from('anticipi_fattura')
    .select('id, linea_id, descrizione, data_scadenza, rimborsato, promemoria_attivi, promemoria_email, promemoria_nome')
    .eq('organization_id', orgId)
    .eq('id', anticipoId)
    .maybeSingle()
  if (!a) return null

  const [{ data: linea }, { data: settings }, { data: legami }, { data: invii }] = await Promise.all([
    sb.from('linee_credito').select('iban').eq('organization_id', orgId).eq('id', a.linea_id).maybeSingle(),
    sb.from('settings').select('denominazione, telefono, email').eq('organization_id', orgId).maybeSingle(),
    sb.from('anticipi_commesse').select('commessa_id').eq('organization_id', orgId).eq('anticipo_id', anticipoId),
    sb.from('promemoria_anticipi').select('tipo, email, importo, inviato_at')
      .eq('organization_id', orgId).eq('anticipo_id', anticipoId).order('inviato_at', { ascending: false }),
  ])

  // La fattura su Fatture in Cloud: importo che manca dalle rate non pagate.
  const rif = estraiFattura(a.descrizione ?? '')
  let fattura: {
    cliente_nome: string; cliente_piva: string | null; rate: { importo: number; stato: string; scadenza: string | null }[]
  } | null = null
  if (rif) {
    const { data: trovate } = await sb
      .from('fatture_emesse')
      .select('data, cliente_nome, cliente_piva, fatture_emesse_rate(importo, stato, scadenza)')
      .eq('organization_id', orgId)
      .eq('tipo', 'fattura')
      .eq('numero', rif.numero)
      .gte('data', `${rif.anno}-01-01`)
      .lte('data', `${rif.anno}-12-31`)
    const scelta = (trovate ?? []).find((f) => !rif.data || f.data === rif.data) ?? (trovate ?? [])[0]
    if (scelta) {
      fattura = {
        cliente_nome: scelta.cliente_nome as string,
        cliente_piva: (scelta.cliente_piva as string | null) ?? null,
        rate: ((scelta.fatture_emesse_rate ?? []) as { importo: number; stato: string; scadenza: string | null }[])
          .map((r) => ({ importo: Number(r.importo) || 0, stato: r.stato, scadenza: r.scadenza })),
      }
    }
  }

  // Le commesse collegate: nome del cliente e, senza fattura, il residuo a saldo.
  const commessaIds = (legami ?? []).map((l) => l.commessa_id as string)
  let commesse: { cliente_nome: string; totale: number }[] = []
  const incassato = new Map<string, number>()
  if (commessaIds.length) {
    const [{ data: cc }, { data: acc }] = await Promise.all([
      sb.from('commesse').select('id, cliente_nome, totale').eq('organization_id', orgId).in('id', commessaIds),
      sb.from('acconti_commessa').select('commessa_id, importo').eq('organization_id', orgId).in('commessa_id', commessaIds),
    ])
    for (const x of acc ?? []) incassato.set(x.commessa_id, (incassato.get(x.commessa_id) ?? 0) + (Number(x.importo) || 0))
    commesse = (cc ?? []).map((c) => ({
      cliente_nome: (c.cliente_nome as string) ?? '',
      totale: Math.max(0, (Number(c.totale) || 0) - (incassato.get(c.id as string) ?? 0)),
    }))
  }

  let importo: number | null = null
  let fonteImporto: ContestoPromemoria['fonteImporto'] = null
  let fatturaPagata = false
  if (fattura && fattura.rate.length > 0) {
    importo = Math.round(fattura.rate.filter((r) => r.stato !== 'pagata').reduce((s, r) => s + r.importo, 0) * 100) / 100
    fonteImporto = 'fattura'
    fatturaPagata = importo <= 0
  } else if (commesse.length) {
    importo = Math.round(commesse.reduce((s, c) => s + c.totale, 0) * 100) / 100
    fonteImporto = 'commesse'
  }

  // Cliente in anagrafica: prima per partita IVA/codice fiscale della fattura,
  // poi per nome esatto. Mai una corrispondenza approssimata.
  let cliente: ClienteRow | null = null
  if (!a.promemoria_email || !a.promemoria_nome) {
    const clienti = await selectAll<ClienteRow>((da, aa) => sb
      .from('clienti').select('tipo, ragione_sociale, nome, cognome, email, cf_piva')
      .eq('organization_id', orgId).order('id').range(da, aa))
    const piva = normCodice(fattura?.cliente_piva)
    cliente =
      (piva ? clienti.find((c) => normCodice(c.cf_piva) === piva) : undefined) ??
      trovaClientePerNome(clienti, commesse[0]?.cliente_nome) ??
      trovaClientePerNome(clienti, fattura?.cliente_nome) ??
      null
  }

  // "DAVIDE PILLITTERI - Fatt. 110/2026 ...": il nome sta prima del trattino.
  const parti = (a.descrizione ?? '').split(/\s+-\s+/)
  const nomeDescrizione = parti.length > 1 ? parti[0].trim() : ''
  const nome =
    a.promemoria_nome?.trim() ||
    commesse[0]?.cliente_nome ||
    (cliente ? nomeCliente(cliente) : '') ||
    // La distinta scrive "NOME COGNOME"; Fatture in Cloud spesso "Cognome Nome".
    maiuscoleIniziali(nomeDescrizione) ||
    maiuscoleIniziali(fattura?.cliente_nome ?? '')

  return {
    anticipoId: a.id,
    descrizione: a.descrizione ?? '',
    scadenza: a.data_scadenza,
    rimborsato: a.rimborsato,
    attivi: a.promemoria_attivi,
    nome,
    email: a.promemoria_email?.trim() || cliente?.email || null,
    emailDaAnagrafica: !a.promemoria_email?.trim() && !!cliente?.email,
    importo,
    fonteImporto,
    fatturaPagata,
    scadenzaFattura: fattura?.rate.filter((r) => r.stato !== 'pagata' && r.scadenza)
      .map((r) => r.scadenza as string).sort()[0] ?? null,
    iban: (linea?.iban as string | null) ?? null,
    azienda: (settings?.denominazione as string) || 'Azienda',
    telefonoAzienda: (settings?.telefono as string | null) ?? null,
    emailAzienda: (settings?.email as string | null) ?? null,
    oggi: oggiRoma(),
    invii: (invii ?? []).map((i) => ({
      tipo: i.tipo as TipoPromemoria,
      email: i.email as string,
      importo: i.importo === null ? null : Number(i.importo),
      inviato_at: i.inviato_at as string,
    })),
  }
}

export function messaggioDaContesto(c: ContestoPromemoria, nome = c.nome) {
  return componiMessaggio({
    nomeCliente: nome,
    descrizione: c.descrizione,
    scadenza: c.scadenza ?? c.oggi,
    oggi: c.oggi,
    importo: c.importo,
    iban: c.iban,
    azienda: c.azienda,
    telefono: c.telefonoAzienda,
    email: c.emailAzienda,
  })
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Manda il promemoria e lo registra. Per le soglie automatiche la registrazione
 * avviene PRIMA dell'invio: l'indice unico fa da lucchetto, cosi' due giri
 * sovrapposti non mandano due email. Se l'invio poi fallisce la riga si toglie.
 */
export async function inviaPromemoria(
  sb: SupabaseClient, orgId: string, c: ContestoPromemoria, tipo: TipoPromemoria, email: string, nome = c.nome,
): Promise<void> {
  const destinatario = email.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)) throw new Error('Indirizzo email non valido')
  if (!c.scadenza) throw new Error('L’anticipo non ha una data di scadenza')

  const { data: riga, error: errReg } = await sb
    .from('promemoria_anticipi')
    .insert({ organization_id: orgId, anticipo_id: c.anticipoId, tipo, email: destinatario, importo: c.importo })
    .select('id')
    .single()
  if (errReg) throw new Error(errReg.code === '23505' ? 'Promemoria già inviato' : errReg.message)

  const { oggetto, testo } = messaggioDaContesto(c, nome)
  const mittente = c.emailAzienda || 'onboarding@resend.dev'
  const resend = new Resend(process.env.RESEND_API_KEY)
  const { error } = await resend.emails.send({
    from: `${c.azienda} <${mittente}>`,
    to: destinatario,
    replyTo: c.emailAzienda ?? undefined,
    subject: oggetto,
    text: testo,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111827;line-height:1.6">${
      escapeHtml(testo).split('\n').join('<br>')
    }</div>`,
  })
  if (error) {
    await sb.from('promemoria_anticipi').delete().eq('id', riga.id)
    throw new Error(error.message)
  }
}
