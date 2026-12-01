// Lettura della distinta di anticipo fatture (Sicilbanca, "Portafoglio effetti -
// Fatture SBF da clienti") dal testo estratto con pdf.js (lib/pdfText.ts).
//
// Logica pura: niente Supabase, niente React. I numeri sono quelli scritti dalla
// banca, mai ricalcolati: l'anticipo deve dire quello che dice la distinta.

export type FatturaDistinta = {
  numero: string
  data: string // YYYY-MM-DD
  anno: number
  cliente: string
  importoAnticipato: number
  importoFattura: number
  scadenza: string // YYYY-MM-DD
}

export type Distinta = {
  dataOperazione: string | null
  /** Conto addebitato con l'anticipo (riga "ANTICIPO S.B.F. ... D"), es. '22/001021388'. */
  contoAddebito: string | null
  fatture: FatturaDistinta[]
}

const DATA = String.raw`(\d{2}\.\d{2}\.\d{4})`
const IMPORTO = String.raw`(\d{1,3}(?:\.\d{3})*,\d{2})`

// Riga di una fattura: n. effetto, stato, % anticipo, importo anticipato,
// importo fattura, scadenza; poi il cliente e "N.FATT. <numero> <data>".
const RIGA_FATTURA = new RegExp(
  String.raw`\b\d+ [A-Z] [\d.,]+ E ${IMPORTO} E ${IMPORTO} ${DATA} (.+?) N\.FATT\. (\S+) ${DATA}`,
  'g',
)
const CONTO_ADDEBITO = new RegExp(
  String.raw`CONTO IN EURO (\d+/\d+)(?:(?!OPERAZIONE).)*?ANTICIPO S\.B\.F\. E ${IMPORTO} D\b`,
)
const DATA_OPERAZIONE = new RegExp(String.raw`Operazione al ${DATA}`)

const isoDa = (gma: string) => {
  const [g, m, a] = gma.split('.')
  return `${a}-${m}-${g}`
}
const numeroDa = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))

/** `null` se il testo non e' una distinta di anticipo fatture. */
export function leggiDistinta(testo: string): Distinta | null {
  const t = testo.replace(/\s+/g, ' ').trim()
  if (!/Importo ant\./.test(t) || !/ANTICIPO/.test(t)) return null

  const fatture: FatturaDistinta[] = []
  for (const m of t.matchAll(RIGA_FATTURA)) {
    const data = isoDa(m[6])
    fatture.push({
      numero: m[5],
      data,
      anno: Number(data.slice(0, 4)),
      cliente: m[4].trim(),
      importoAnticipato: numeroDa(m[1]),
      importoFattura: numeroDa(m[2]),
      scadenza: isoDa(m[3]),
    })
  }
  if (fatture.length === 0) return null

  const op = t.match(DATA_OPERAZIONE)
  const conto = t.match(CONTO_ADDEBITO)
  return {
    dataOperazione: op ? isoDa(op[1]) : null,
    contoAddebito: conto ? conto[1] : null,
    fatture,
  }
}

/** Stesso formato degli anticipi gia' inseriti: 'Fatt. 110/2026 del 27/10/2026'. */
export function riferimentoFattura(f: FatturaDistinta): string {
  const [a, m, g] = f.data.split('-')
  return `Fatt. ${f.numero}/${f.anno} del ${g}/${m}/${a}`
}

/** La linea il cui nome contiene le ultime 4 cifre del conto (…1388 → "SICILBANCA (1388)"). */
export function lineaPerConto<L extends { id: string; nome: string }>(
  linee: L[],
  conto: string | null,
): L | null {
  if (!conto) return null
  const cifre = conto.replace(/\D/g, '').slice(-4)
  if (cifre.length < 4) return null
  return linee.find((l) => l.nome.includes(cifre)) ?? null
}
