// Archivio inox → listino: progetti, editor e calcolo continuano a usare ListinoInox, che ora si
// costruisce dall'archivio (profili, accessori, vetri) piu' le impostazioni dell'organizzazione
// (€/kg, guarnizione, taglio barre). Spec 2026-12-13. Puro, senza Supabase.
import { InoxEngine as E, type Finitura, type PrezziProgetto } from '@/lib/inox/motore'
import { costoAlMetro } from '@/lib/inox/esp'
import { eFinitura } from '@/lib/inox/finiture'
import type { ArticoloInox, ListinoInox } from '@/types/inox'

export interface ImpostazioniInox {
  kg: PrezziProgetto['kg']
  gasket: number
  cut: ListinoInox['cut']
}

/** Costo usato nei prezzi: manuale se c'e'; altro fornitore = prezzo del Magazzino; altrimenti il prezzo ESP solo con codice confermato */
export function costoArticolo(a: ArticoloInox): number | null {
  if (a.costo_manuale !== null && Number.isFinite(a.costo_manuale)) return a.costo_manuale
  if (a.fornitore_id) {
    if (a.fuori_catalogo || a.prezzo_catalogo === null || !Number.isFinite(a.prezzo_catalogo)) return null
    return a.tipo === 'profilo' ? costoAlMetro(a.prezzo_catalogo, a.um_catalogo, a.lunghezza_barra_mm) : a.prezzo_catalogo
  }
  if (a.stato_codice !== 'confermato' || a.prezzo_esp === null) return null
  if (a.tipo === 'profilo') return costoAlMetro(a.prezzo_esp, a.um_esp, a.lunghezza_barra_mm)
  return a.prezzo_esp
}

/** foto_url del Magazzino e' un percorso nel bucket pubblico «magazzino» (come toMagazzinoUrl); gli URL restano */
export function urlFotoMagazzino(percorso: string | null, baseSupabase: string | undefined): string | null {
  if (!percorso) return null
  if (/^https?:/i.test(percorso)) return percorso
  return `${baseSupabase ?? ''}/storage/v1/object/public/magazzino/${percorso}`
}

/** Un vetro costa a m²: si collegano solo articoli venduti a m² */
export function collegabileAVetro(um: string | null): boolean {
  return /^m(q|2|²)$/i.test((um ?? '').trim())
}

/** Profili dell'archivio usabili in progettazione: chiavi «tubo|finitura» */
export function profiliDisponibili(articoli: Pick<ArticoloInox, 'tipo' | 'tubo' | 'finitura'>[]): Set<string> {
  return new Set(articoli.filter(a => a.tipo === 'profilo' && a.tubo && a.finitura).map(a => `${a.tubo}|${a.finitura}`))
}

/** Il fornitore Edilsider (prezzi dal lettore ESP), riconosciuto dal nome */
export function idEdilsider(fornitori: { id: string; nome: string }[]): string | null {
  return fornitori.find(f => /edilsider/i.test(f.nome))?.id ?? null
}

const inOrdine = (a: ArticoloInox[]) => [...a].sort((x, y) => x.ordine - y.ordine)

export function listinoDaArchivio(imp: ImpostazioniInox, articoli: ArticoloInox[]): ListinoInox {
  const over: Record<string, number> = {}
  const vetri: Record<string, number> = {}
  const spessori: Record<string, number> = {}
  const acc: ListinoInox['acc'] = []
  for (const a of inOrdine(articoli)) {
    const costo = costoArticolo(a)
    if (a.tipo === 'profilo' && a.tubo && a.finitura && costo !== null) over[`${a.tubo}|${a.finitura}`] = costo
    if (a.tipo === 'accessorio') acc.push({ c: a.codice ?? a.codice_esp ?? '', d: a.descrizione, q: a.q ?? 1, m: a.m ?? 'v', p: costo ?? 0 })
    // Un vetro senza prezzo resta tra i tipi (spessori, 0 = non si sa) ma non porta a zero il prezzo nelle vetrine
    if (a.tipo === 'vetro' && a.descrizione.trim()) {
      if (costo !== null) vetri[a.descrizione] = costo
      spessori[a.descrizione] = a.spessore !== null && Number.isFinite(a.spessore) ? a.spessore : 0
    }
  }
  return {
    prices: { kg: { ...imp.kg }, gasket: imp.gasket, over },
    vetri, spessori, acc, cut: { ...imp.cut },
  }
}

export function impostazioniDaListino(l: ListinoInox): ImpostazioniInox {
  return { kg: { ...l.prices.kg }, gasket: l.prices.gasket, cut: { ...l.cut } }
}

const vuoto = (tipo: ArticoloInox['tipo'], ordine: number): Omit<ArticoloInox, 'id'> => ({
  tipo, codice: null, codice_esp: null, reparto_esp: null, stato_codice: null, tubo: null, finitura: null, descrizione: '',
  immagine_url: null, um_esp: null, lunghezza_barra_mm: null, prezzo_esp: null, prezzo_at: null, prezzo_errore: false,
  costo_manuale: null, spessore: null, q: null, m: null, ordine,
  fornitore_id: null, fornitore_nome: null, prezzo_catalogo: null, um_catalogo: null, fuori_catalogo: false,
})

/** Prima apertura: l'archivio nasce dal listino scritto a mano (nessun codice diventa un collegamento ESP) */
export function articoliDaListino(l: ListinoInox): Omit<ArticoloInox, 'id'>[] {
  const out: Omit<ArticoloInox, 'id'>[] = []
  for (const [chiave, costo] of Object.entries(l.prices.over)) {
    const [tubo, fin] = chiave.split('|')
    if (!(tubo in E.CAT) || !eFinitura(fin)) continue
    out.push({ ...vuoto('profilo', out.length), tubo, finitura: fin, descrizione: descrizioneProfilo(tubo, fin), costo_manuale: costo })
  }
  l.acc.forEach((a, i) => out.push({ ...vuoto('accessorio', i), codice: a.c || null, descrizione: a.d, q: a.q, m: a.m, costo_manuale: a.p }))
  Object.entries(l.vetri).forEach(([nome, prezzo], i) => {
    const t = l.spessori?.[nome] ?? E.GLASS.find(g => g[0] === nome)?.[1] ?? null
    out.push({ ...vuoto('vetro', i), descrizione: nome, spessore: t || null, costo_manuale: prezzo })
  })
  return out
}

/**
 * €/m forzati del progetto da tenere ricopiando l'archivio: solo quelli scritti nella vetrina, cioe' diversi sia
 * dal listino di prima sia da quello nuovo (dopo un aggiornamento interrotto la vetrina ha gia' i valori nuovi).
 */
export function overDaTenere(vecchioListino: Record<string, number>, nuovoListino: Record<string, number>, progetto: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(progetto).filter(([k, v]) => vecchioListino[k] !== v && nuovoListino[k] !== v))
}

/** Un profilo si collega solo a un codice venduto a barra o a metro: con altre unita' non c'e' un €/m */
export function collegabileAProfilo(um: string | null): boolean {
  return costoAlMetro(1, um, null) !== null
}

/** Descrizione proposta per un profilo: «40x20x2.L lucido» */
export const descrizioneProfilo = (tubo: string, f: Finitura) => `${E.util.ktag(tubo, f)} ${E.util.finName(f)}`
