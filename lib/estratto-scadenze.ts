// Estratto scadenze (PDF ed Excel): filtri dall'URL, selezione, ordinamento, totali, testi.
// Spec docs/superpowers/specs/2026-12-13-estratto-scadenze-design.md. Puro, senza Supabase.
import { formatEuro } from '@/lib/pricing'
import type { CategoriaScadenza } from '@/types/commessa'
import type { StatoPagamento, TipoFatturaFornitore } from '@/types/fatture-fornitori'

export const CATEGORIE_SCADENZA: CategoriaScadenza[] = ['finanziamento', 'assegno', 'utenza', 'tassa', 'altro']

export const ETICHETTA_CATEGORIA: Record<CategoriaScadenza, string> = {
  finanziamento: 'Finanziamento', assegno: 'Assegno / Bonifico', utenza: 'Utenza', tassa: 'Tassa', altro: 'Altro',
}

export type StatoRigaEstratto = 'pagata' | 'da_pagare' | 'annullata'
export const ETICHETTA_STATO_RIGA: Record<StatoRigaEstratto, string> = { pagata: 'Pagata', da_pagare: 'Da pagare', annullata: 'Annullata' }

const ETICHETTA_STATO_FATTURA: Record<StatoPagamento, string> = { pagata: 'pagata', parziale: 'pagata in parte', da_pagare: 'da pagare', scaduta: 'scaduta' }

export type StatoFiltro = 'tutte' | 'da_pagare' | 'pagate'
export const ETICHETTA_STATO_FILTRO: Record<StatoFiltro, string> = { tutte: 'Tutte', da_pagare: 'Da pagare', pagate: 'Pagate' }

export interface FiltriEstratto {
  dal: string
  al: string
  categorie: CategoriaScadenza[]
  stato: StatoFiltro
  annullate: boolean
  daProgrammare: boolean
}

export interface FatturaEstratto {
  tipo: TipoFatturaFornitore
  numero: string | null
  data: string
  /** Quota coperta da questa scadenza (con segno per le note di credito) */
  quota: number
  /** null = documento non piu' presente tra le fatture sincronizzate */
  stato: StatoPagamento | null
}

export interface RigaEstratto {
  id: string
  data: string | null
  fornitore: string
  descrizione: string
  rata: string | null
  categoria: CategoriaScadenza
  conto: string | null
  importo: number
  stato: StatoRigaEstratto
  fatture: FatturaEstratto[]
  /** Percorso nel bucket dell'immagine da mostrare (anteprima del PDF o foto) */
  allegato: string | null
}

const DATA = /^\d{4}-\d{2}-\d{2}$/
const dataValida = (v: unknown): v is string => {
  if (typeof v !== 'string' || !DATA.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}
const primo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export function leggiFiltri(p: Record<string, string | string[] | undefined>, oggi: string): FiltriEstratto {
  // Se una sola data e' buona, l'altra prende l'anno di quella; se nessuna, l'anno di oggi
  const dalOk = dataValida(primo(p.dal)) ? primo(p.dal)! : null
  const alOk = dataValida(primo(p.al)) ? primo(p.al)! : null
  const anno = (dalOk ?? alOk ?? oggi).slice(0, 4)
  let dal = dalOk ?? `${anno}-01-01`
  let al = alOk ?? `${anno}-12-31`
  if (dal > al) [dal, al] = [al, dal]
  const chieste = (primo(p.cat) ?? '').split(',').filter((c): c is CategoriaScadenza => (CATEGORIE_SCADENZA as string[]).includes(c))
  const categorie = chieste.length ? CATEGORIE_SCADENZA.filter(c => chieste.includes(c)) : [...CATEGORIE_SCADENZA]
  const s = primo(p.stato)
  return {
    dal, al, categorie,
    stato: s === 'da_pagare' || s === 'pagate' ? s : 'tutte',
    annullate: primo(p.annullate) === '1',
    daProgrammare: primo(p.daprogrammare) === '1',
  }
}

export function filtriInUrl(f: FiltriEstratto): string {
  return new URLSearchParams({
    dal: f.dal, al: f.al, cat: f.categorie.join(','), stato: f.stato,
    annullate: f.annullate ? '1' : '0', daprogrammare: f.daProgrammare ? '1' : '0',
  }).toString()
}

export function selezionaRighe(righe: RigaEstratto[], f: FiltriEstratto): RigaEstratto[] {
  return righe
    .filter(r => f.categorie.includes(r.categoria))
    .filter(r => (r.data === null ? f.daProgrammare : r.data >= f.dal && r.data <= f.al))
    .filter(r => r.stato !== 'annullata' || f.annullate)
    .filter(r => f.stato === 'tutte' || (f.stato === 'pagate' ? r.stato === 'pagata' : r.stato === 'da_pagare'))
    .sort((a, b) => {
      if (a.data !== b.data) return a.data === null ? 1 : b.data === null ? -1 : a.data.localeCompare(b.data)
      return a.fornitore.localeCompare(b.fornitore, 'it')
    })
}

export interface TotaliEstratto {
  perCategoria: { categoria: CategoriaScadenza; pagato: number; daPagare: number; totale: number; n: number }[]
  pagato: number
  daPagare: number
  totale: number
}

/** Le annullate si possono mostrare ma non contano, come nel resto dell'app */
export function totaliEstratto(righe: RigaEstratto[]): TotaliEstratto {
  const per = new Map<CategoriaScadenza, TotaliEstratto['perCategoria'][number]>()
  let pagato = 0, daPagare = 0
  for (const r of righe) {
    if (r.stato === 'annullata') continue
    const t = per.get(r.categoria) ?? { categoria: r.categoria, pagato: 0, daPagare: 0, totale: 0, n: 0 }
    if (r.stato === 'pagata') { t.pagato += r.importo; pagato += r.importo } else { t.daPagare += r.importo; daPagare += r.importo }
    t.totale += r.importo; t.n++
    per.set(r.categoria, t)
  }
  return {
    perCategoria: CATEGORIE_SCADENZA.filter(c => per.has(c)).map(c => per.get(c)!),
    pagato, daPagare, totale: pagato + daPagare,
  }
}

export const euro = (n: number) => `${formatEuro(n)} €`
export const dataIt = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}` }

export function testoFattura(f: FatturaEstratto): string {
  const tipo = f.tipo === 'nota_credito' ? 'N.C.' : 'Fatt.'
  const stato = f.stato ? ETICHETTA_STATO_FATTURA[f.stato] : 'non trovata su FiC'
  return `${tipo} ${f.numero || 's.n.'}${f.data ? ` del ${dataIt(f.data)}` : ''} · ${euro(f.quota)} · ${stato}`
}

export function nomeFileEstratto(f: FiltriEstratto): string {
  const corta = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y.slice(2)}` }
  return `Estratto scadenze dal ${corta(f.dal)} al ${corta(f.al)}`
}

/** Immagine da mostrare: anteprima della prima pagina per i PDF, la foto se e' un'immagine */
export function immagineAllegato(fotoPath: string | null, anteprimaPath: string | null): string | null {
  if (anteprimaPath) return anteprimaPath
  if (fotoPath && !/\.pdf$/i.test(fotoPath)) return fotoPath
  return null
}

/** Gli allegati stanno sotto `<organizzazione>/…`: un percorso chiesto dal browser deve stare li' */
export function percorsoDellOrg(percorso: string, orgId: string): boolean {
  return percorso.startsWith(`${orgId}/`) && !percorso.split('/').includes('..')
}
