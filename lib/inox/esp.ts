// Catalogo ESP (Edilsider) per l'archivio inox: lettura delle descrizioni dei tubolari, legame con le
// misure del motore e prezzo al metro dal prezzo a barra. Puro, senza Supabase.
import { InoxEngine as E, type Finitura } from '@/lib/inox/motore'
import { materialeDi, SPESSORI_FERRO, type Materiale } from '@/lib/inox/finiture'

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
  const N = String.raw`(\d+(?:[.,]\d+)?)`
  // Inox: finitura prima della misura («... AISI 304 SATINATO 40X40X2MM.»); ferro: misura prima («40X40X2MM. NERO S235J2H»)
  const inox = d.match(new RegExp(String.raw`TUBOLARE\s+(QUADRO|RETTANGOLO)\b.*?\b(GREZZO|SATINATO|LUCIDO)\b\s+${N}X${N}X${N}\s*MM`))
  const ferro = inox ? null : d.match(new RegExp(String.raw`TUBOLARE\s+(QUADRO|RETTANGOLO)\s+${N}X${N}X${N}\s*MM\b.*?\b(NERO|ZINCATO)\b`))
  if (!inox && !ferro) return null
  const [forma, a, b, s, fin] = inox ? [inox[1], inox[3], inox[4], inox[5], inox[2]] : [ferro![1], ferro![2], ferro![3], ferro![4], ferro![5]]
  const l = d.match(/LUNGHEZZA\s+(\d+)\s*MM/)
  const FIN: Record<string, Finitura> = { SATINATO: 'sat', GREZZO: 'grezzo', LUCIDO: 'lucido', NERO: 'nero', ZINCATO: 'zincato' }
  return {
    forma: forma === 'QUADRO' ? 'quadro' : 'rettangolo',
    a: num(a), b: num(b), s: num(s),
    finitura: FIN[fin],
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
  materiale: Materiale = 'inox',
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
    if (materialeDi(t.finitura) !== materiale) continue
    if (materiale === 'ferro' && !SPESSORI_FERRO.includes(t.s)) continue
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

/** Un codice ESP di tubo va su un profilo dello stesso materiale; se la descrizione non si legge non si blocca */
export function codiceDelMateriale(descrizione: string, finituraProfilo: Finitura): boolean {
  const t = leggiTubolare(descrizione)
  return !t || materialeDi(t.finitura) === materialeDi(finituraProfilo)
}
