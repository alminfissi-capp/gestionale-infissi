// Catalogo ESP (Edilsider) per l'archivio inox: lettura delle descrizioni dei tubolari, legame con le
// misure del motore e prezzo al metro dal prezzo a barra. Puro, senza Supabase.
import { InoxEngine as E, type Finitura } from '@/lib/inox/motore'

export interface TubolareEsp {
  forma: 'quadro' | 'rettangolo'
  a: number
  b: number
  s: number
  finitura: Finitura
  lunghezzaMm: number
}

const LUNGHEZZA_BARRA = 6000
const num = (t: string) => Number(t.replace(',', '.'))

/** "TUBOLARE QUADRO INOX AISI 304 GREZZO 20X20X2MM. LUNGHEZZA 6000MM." → misure e finitura; null se non si legge */
export function leggiTubolare(descrizione: string): TubolareEsp | null {
  const d = descrizione.toUpperCase()
  const m = d.match(/TUBOLARE\s+(QUADRO|RETTANGOLO)\b.*?\b(GREZZO|SATINATO)\b\s+(\d+(?:[.,]\d+)?)X(\d+(?:[.,]\d+)?)X(\d+(?:[.,]\d+)?)\s*MM/)
  if (!m) return null
  const l = d.match(/LUNGHEZZA\s+(\d+)\s*MM/)
  return {
    forma: m[1] === 'QUADRO' ? 'quadro' : 'rettangolo',
    a: num(m[3]), b: num(m[4]), s: num(m[5]),
    finitura: m[2] === 'SATINATO' ? 'sat' : 'grezzo',
    lunghezzaMm: l ? Number(l[1]) : LUNGHEZZA_BARRA,
  }
}

/** Chiave del catalogo del motore ("25x15x1.5", lato lungo prima) se il motore conosce la misura */
export function tuboDelMotore(t: TubolareEsp): string | null {
  const k = `${Math.max(t.a, t.b)}x${Math.min(t.a, t.b)}x${t.s}`
  return k in E.CAT ? k : null
}

/** €/m: barra (BR) = prezzo ÷ lunghezza; metro (ML) = prezzo; altre unita' = non si sa */
export function costoAlMetro(prezzo: number | null, um: string | null, lunghezzaMm: number | null): number | null {
  if (prezzo === null || !Number.isFinite(prezzo)) return null
  const u = (um ?? '').toUpperCase()
  if (u === 'ML') return prezzo
  if (u === 'BR') return prezzo / ((lunghezzaMm && lunghezzaMm > 0 ? lunghezzaMm : LUNGHEZZA_BARRA) / 1000)
  return null
}

export interface PropostaTubo { tubo: string; finitura: Finitura; codice: string; reparto: number | null; lunghezzaMm: number; descrizione: string }

/** Un codice ESP per ogni tubo+finitura del motore trovato nel catalogo (il primo in ordine, mai i _PVC), esclusi quelli gia' in archivio */
export function proposteTubi(
  catalogo: { codice: string; descrizione: string; reparto: number | null }[],
  esistenti: { tubo: string | null; finitura: Finitura | null }[],
): PropostaTubo[] {
  const gia = new Set(esistenti.map(e => `${e.tubo}|${e.finitura}`))
  const scelte = new Map<string, PropostaTubo>()
  for (const r of [...catalogo].sort((x, y) => x.codice.localeCompare(y.codice))) {
    if (/_PVC$/i.test(r.codice)) continue
    const t = leggiTubolare(r.descrizione)
    const tubo = t && tuboDelMotore(t)
    if (!t || !tubo) continue
    const chiave = `${tubo}|${t.finitura}`
    if (gia.has(chiave) || scelte.has(chiave)) continue
    scelte.set(chiave, { tubo, finitura: t.finitura, codice: r.codice, reparto: r.reparto, lunghezzaMm: t.lunghezzaMm, descrizione: r.descrizione })
  }
  return [...scelte.values()]
}

/** Filtro PostgREST .or() su codice o descrizione; valori tra virgolette per tenere le virgole dei codici ESP */
export function filtroRicercaEsp(testo: string): string | null {
  const t = testo.replace(/["\%_*()]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return null
  return ['codice', 'descrizione'].map(c => `${c}.ilike."%${t}%"`).join(',')
}
