/** Parametri del rilievo per la trasmittanza (colonna rilievi_veloci.trasmittanza) e zona dal comune. */
import { ugValido, type ParametriVetro } from './formula'
import { eZona, type Zona } from './limiti'

export interface ParametriRilievoT extends Partial<ParametriVetro> { comune?: string; zona?: Zona }

/** Legge il JSON salvato tenendo solo i campi validi. */
export function leggiParametri(v: unknown): ParametriRilievoT {
  if (!v || typeof v !== 'object') return {}
  const o = v as Record<string, unknown>
  const out: ParametriRilievoT = {}
  if (typeof o.ug === 'number' && ugValido(o.ug)) out.ug = o.ug
  if (typeof o.bassoEmissivo === 'boolean') out.bassoEmissivo = o.bassoEmissivo
  if (typeof o.canalinaCalda === 'boolean') out.canalinaCalda = o.canalinaCalda
  if (typeof o.comune === 'string' && o.comune.trim()) out.comune = o.comune.trim()
  if (eZona(o.zona)) out.zona = o.zona
  return out
}

/** Override della voce (colonna rilievo_veloce_voci.trasmittanza): solo i parametri del vetro. */
export function leggiOverride(v: unknown): Partial<ParametriVetro> | null {
  const { ug, bassoEmissivo, canalinaCalda } = leggiParametri(v)
  const out: Partial<ParametriVetro> = {
    ...(ug !== undefined ? { ug } : {}),
    ...(bassoEmissivo !== undefined ? { bassoEmissivo } : {}),
    ...(canalinaCalda !== undefined ? { canalinaCalda } : {}),
  }
  return Object.keys(out).length > 0 ? out : null
}

/** Nome del comune senza maiuscole, accenti, apostrofi e spazi doppi (FP: "FORLI'"). */
export function normaComune(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['`’]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Zona del comune; null se non trovato o se piu' comuni con lo stesso nome hanno zone diverse. */
export function zonaProposta(comuni: { comune: string | null; zona: string | null }[], testo: string | null | undefined): Zona | null {
  if (!testo || !testo.trim()) return null
  const cercato = normaComune(testo)
  const zone = new Set(comuni.filter(c => c.comune && normaComune(c.comune) === cercato).map(c => c.zona))
  if (zone.size !== 1) return null
  const z = [...zone][0]
  return eZona(z) ? z : null
}

/**
 * Zona da mettere nel certificato: quella scelta a mano, o quella del comune scritto e salvato.
 * Mai dalla sola citta' della scheda cliente (puo' essere la residenza, non il cantiere): li' e' solo una proposta.
 */
export function zonaDelCertificato(p: ParametriRilievoT, propostaDalComune: Zona | null): Zona | null {
  return p.zona ?? (p.comune ? propostaDalComune : null)
}

/** Stessi parametri (spunte assenti = false): serve a sapere se il modulo ha modifiche non salvate. */
export function parametriUguali(a: ParametriRilievoT, b: ParametriRilievoT): boolean {
  return (a.ug ?? null) === (b.ug ?? null) && Boolean(a.bassoEmissivo) === Boolean(b.bassoEmissivo) &&
    Boolean(a.canalinaCalda) === Boolean(b.canalinaCalda) && (a.comune ?? '') === (b.comune ?? '') && (a.zona ?? null) === (b.zona ?? null)
}
