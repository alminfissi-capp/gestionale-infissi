// Promemoria di pagamento delle fatture anticipate — logica pura, nessun Supabase.
import { formatEuro } from '@/lib/pricing'

export type TipoPromemoria = '15' | '10' | '5' | 'manuale'
export const SOGLIE_PROMEMORIA = [15, 10, 5] as const

export const LABEL_PROMEMORIA: Record<TipoPromemoria, string> = {
  '15': '15 giorni prima',
  '10': '10 giorni prima',
  '5': '5 giorni prima',
  manuale: 'manuale',
}

export type FatturaDaDescrizione = { numero: string; anno: number; data: string | null }

/**
 * Numero e data della fattura dalla descrizione dell'anticipo, scritta come la
 * compila la distinta: "DAVIDE PILLITTERI - Fatt. 110/2026 del 27/10/2026".
 * `data` torna in ISO. Null se nella descrizione non c'e' un "numero/anno".
 */
export function estraiFattura(descrizione: string): FatturaDaDescrizione | null {
  const m = descrizione.match(/(\d+)\s*\/\s*(\d{4})(?:\s+del\s+(\d{1,2})\/(\d{1,2})\/(\d{4}))?/i)
  if (!m) return null
  const data = m[3] ? `${m[5]}-${m[4].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null
  return { numero: m[1], anno: Number(m[2]), data }
}

/** Giorni da `da` ad `a` (date ISO, senza fuso). Negativo se `a` e' passata. */
export function giorniTra(da: string, a: string): number {
  const ms = Date.parse(`${a}T00:00:00Z`) - Date.parse(`${da}T00:00:00Z`)
  return Math.round(ms / 86_400_000)
}

/**
 * Il promemoria automatico che tocca oggi, o null. La finestra e' la soglia piu'
 * piccola non ancora superata: a 12 giorni tocca il "15", a 8 il "10", a 3 il "5".
 * Cosi' un giro saltato si recupera il giorno dopo, e chi accende l'interruttore a
 * 8 giorni riceve solo il "10" invece di tre email insieme. Mai dopo la scadenza.
 */
export function sogliaDovuta(giorniAllaScadenza: number, giaInviati: readonly string[]): TipoPromemoria | null {
  if (giorniAllaScadenza < 0) return null
  const finestra = [...SOGLIE_PROMEMORIA].reverse().find((s) => giorniAllaScadenza <= s)
  if (finestra === undefined) return null
  const tipo = String(finestra) as TipoPromemoria
  return giaInviati.includes(tipo) ? null : tipo
}

const formatData = (iso: string) => iso.split('-').reverse().join('/')

export type DatiMessaggio = {
  nomeCliente: string
  descrizione: string
  scadenza: string // ISO
  oggi: string // ISO, Europe/Rome
  importo: number | null
  iban: string | null
  azienda: string
  telefono: string | null
  email: string | null
}

/** Riferimento della fattura nel testo: "n. 110/2026 del 27/10/2026", o la descrizione. */
export function riferimentoFattura(descrizione: string): string {
  const f = estraiFattura(descrizione)
  if (!f) return `“${descrizione.trim() || 'fattura'}”`
  return `n. ${f.numero}/${f.anno}${f.data ? ` del ${formatData(f.data)}` : ''}`
}

function telefonoLeggibile(t: string): string {
  const c = t.replace(/\D/g, '')
  return c.length === 10 ? `${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6)}` : t
}

export function componiMessaggio(d: DatiMessaggio): { oggetto: string; testo: string } {
  const rif = riferimentoFattura(d.descrizione)
  const giorni = giorniTra(d.oggi, d.scadenza)
  const quando = formatData(d.scadenza)
  const importo = d.importo !== null && d.importo > 0 ? `, per un importo di € ${formatEuro(d.importo)}` : ''

  const apertura =
    giorni < 0 ? `le ricordiamo che il ${quando} è scaduto il pagamento della fattura ${rif}${importo}. La preghiamo di provvedere al più presto.`
    : giorni === 0 ? `le ricordiamo che oggi, ${quando}, scade il pagamento della fattura ${rif}${importo}.`
    : giorni === 1 ? `le ricordiamo che domani, ${quando}, scade il pagamento della fattura ${rif}${importo}.`
    : `le ricordiamo che tra ${giorni} giorni, il ${quando}, scade il pagamento della fattura ${rif}${importo}.`

  const righe = [`Gentile ${d.nomeCliente.trim() || 'Cliente'},`, '', apertura]
  if (d.iban?.trim()) {
    righe.push(
      '',
      'Può effettuare il pagamento con bonifico bancario sul seguente IBAN:',
      d.iban.replace(/\s+/g, '').toUpperCase(),
      'indicando nella causale il numero della fattura.',
    )
  }
  righe.push('', 'Se ha già provveduto al pagamento, non tenga conto di questo messaggio.')
  const contatti = [
    d.telefono ? `al numero ${telefonoLeggibile(d.telefono)}` : null,
    d.email ? `all'indirizzo ${d.email}` : null,
  ].filter(Boolean)
  if (contatti.length) righe.push('', `Per qualsiasi chiarimento siamo a disposizione ${contatti.join(' o ')}.`)
  righe.push('', 'Cordiali saluti,', d.azienda)

  const oggetto = giorni < 0
    ? `Sollecito di pagamento fattura ${rif.replace(/ del .*/, '')} – ${d.azienda}`
    : `Promemoria scadenza fattura ${rif.replace(/ del .*/, '')} – ${d.azienda}`
  return { oggetto, testo: righe.join('\n') }
}
