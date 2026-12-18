/**
 * Limiti di trasmittanza per le detrazioni (ENEA). Verificati il 2026-12-18 sul testo:
 * DM 6 agosto 2020 "Requisiti", Allegato E, Tabella 1, riga iv "Sostituzione di finestre
 * comprensive di infissi (calcolo secondo le norme UNI EN ISO 10077-1)".
 * NON si usa la tabella di FP PRO trasmtermica_zone (ferma ai decreti 2008-2011).
 */

export type Zona = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'

export const ZONE: Zona[] = ['A', 'B', 'C', 'D', 'E', 'F']

export const LIMITI_UW: Record<Zona, number> = { A: 2.6, B: 2.6, C: 1.75, D: 1.67, E: 1.3, F: 1.0 }

export const FONTE_LIMITI = 'D.M. 6 agosto 2020, Allegato E, Tabella 1, riga iv (UNI EN ISO 10077-1)'

export function esitoLimite(uw: number, zona: Zona): { limite: number; rispettato: boolean } {
  const limite = LIMITI_UW[zona]
  return { limite, rispettato: uw <= limite }
}

export function eZona(v: unknown): v is Zona {
  return typeof v === 'string' && (ZONE as string[]).includes(v)
}
