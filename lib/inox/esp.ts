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

/** id = riga gia' in archivio senza codice (si aggiorna), null = riga nuova */
export interface PropostaTubo { id: string | null; tubo: string; finitura: Finitura; codice: string; reparto: number | null; lunghezzaMm: number; descrizione: string }

/**
 * Un codice ESP per ogni tubo+finitura del motore trovato nel catalogo (il primo in ordine, solo AISI 304, mai i _PVC).
 * Salta i tubi gia' collegati a un codice; a quelli in archivio senza codice propone aggiornando la loro riga.
 */
export function proposteTubi(
  catalogo: { codice: string; descrizione: string; reparto: number | null }[],
  esistenti: { id: string; tubo: string | null; finitura: Finitura | null; codice_esp: string | null; fornitore_id?: string | null }[],
): PropostaTubo[] {
  // Un profilo gia' collegato (a ESP o a un altro fornitore) non riceve proposte
  const legato = (e: (typeof esistenti)[number]) => Boolean(e.codice_esp || e.fornitore_id)
  const collegati = new Set(esistenti.filter(legato).map(e => `${e.tubo}|${e.finitura}`))
  const senzaCodice = new Map(esistenti.filter(e => !legato(e)).map(e => [`${e.tubo}|${e.finitura}`, e.id]))
  const scelte = new Map<string, PropostaTubo>()
  for (const r of [...catalogo].sort((x, y) => x.codice.localeCompare(y.codice))) {
    if (/_PVC$/i.test(r.codice) || /AISI\s*3(?!04)\d\d/i.test(r.descrizione)) continue
    const t = leggiTubolare(r.descrizione)
    const tubo = t && tuboDelMotore(t)
    if (!t || !tubo) continue
    const chiave = `${tubo}|${t.finitura}`
    if (collegati.has(chiave) || scelte.has(chiave)) continue
    scelte.set(chiave, { id: senzaCodice.get(chiave) ?? null, tubo, finitura: t.finitura, codice: r.codice, reparto: r.reparto, lunghezzaMm: t.lunghezzaMm, descrizione: r.descrizione })
  }
  return [...scelte.values()]
}

/** Filtro PostgREST .or() su codice o descrizione; valori tra virgolette per tenere le virgole dei codici ESP */
export function filtroRicercaEsp(testo: string): string | null {
  // _ resta (nell'ilike vale un carattere qualsiasi, quindi trova anche se stesso); le parole possono essere distanti
  const t = testo.replace(/["\%*()]/g, ' ').trim().split(/\s+/).filter(Boolean).join('%')
  if (!t) return null
  return ['codice', 'descrizione'].map(c => `${c}.ilike."%${t}%"`).join(',')
}

/** Unita' di un codice nuovo di un altro fornitore (BR/ML vanno bene anche per i profili) */
export const UNITA_NUOVO_CODICE = ['PZ', 'BR', 'ML', 'MQ'] as const
export type UnitaNuovoCodice = (typeof UNITA_NUOVO_CODICE)[number]

/** Messaggio d'errore del modulo «Nuovo codice», null se va bene */
export function validaNuovoCodice(a: { codice: string; descrizione: string; um: string; lunghezzaBarraMm: number | null; prezzo: number | null }): string | null {
  if (!a.codice.trim()) return 'Scrivi il codice'
  if (!a.descrizione.trim()) return 'Scrivi la descrizione'
  if (!(UNITA_NUOVO_CODICE as readonly string[]).includes(a.um)) return "Scegli l'unità"
  if (a.um === 'BR' && !(a.lunghezzaBarraMm !== null && Number.isFinite(a.lunghezzaBarraMm) && a.lunghezzaBarraMm > 0)) return 'Scrivi la lunghezza della barra'
  if (a.prezzo !== null && !(Number.isFinite(a.prezzo) && a.prezzo >= 0)) return 'Prezzo non valido'
  return null
}

/** Validita' della cache prezzi del servizio ESP (PREZZO_TTL_MS in actions/magazzino.ts) */
const TTL_PREZZO_ESP_MS = 12 * 60 * 60 * 1000

/**
 * Prezzo letto davvero: se ESP non risponde getPrezzoLive rimanda la cache scaduta come se fosse buona;
 * quella non e' un aggiornamento (la riga va segnata «non aggiornato» e tiene il prezzo di prima).
 */
export function prezzoEspValido(p: { prezzo: number | null; da_cache: boolean; fetched_at: string } | null, ora: number): boolean {
  if (!p || typeof p.prezzo !== 'number' || !Number.isFinite(p.prezzo) || p.prezzo <= 0) return false
  return !(p.da_cache && ora - new Date(p.fetched_at).getTime() >= TTL_PREZZO_ESP_MS)
}
