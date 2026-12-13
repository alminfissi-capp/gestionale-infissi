// Finiture dei tubi delle vetrine e materiale: inox S satinato, L lucido, G grezzo; ferro N nero, Z zincato.
// Una vetrina e' tutta di un materiale; dentro il materiale le finiture si mescolano. Spec 2026-12-13. Puro.
import { InoxEngine as E, type Finitura } from '@/lib/inox/motore'

export type { Finitura }
export type Materiale = 'inox' | 'ferro'

export const FINITURE: Finitura[] = ['sat', 'lucido', 'grezzo', 'nero', 'zincato']
const DATI: Record<Finitura, { sigla: string; nome: string; materiale: Materiale }> = {
  sat: { sigla: 'S', nome: 'satinato', materiale: 'inox' },
  lucido: { sigla: 'L', nome: 'lucido', materiale: 'inox' },
  grezzo: { sigla: 'G', nome: 'grezzo', materiale: 'inox' },
  nero: { sigla: 'N', nome: 'nero', materiale: 'ferro' },
  zincato: { sigla: 'Z', nome: 'zincato', materiale: 'ferro' },
}
/** Spessori dei tubi di ferro usati nelle vetrine */
export const SPESSORI_FERRO = [1.5, 2, 3]

export const eFinitura = (v: unknown): v is Finitura => typeof v === 'string' && v in DATI
export const sigla = (f: Finitura) => DATI[f].sigla
export const nomeFinitura = (f: Finitura) => DATI[f].nome
export const materialeDi = (f: Finitura): Materiale => DATI[f].materiale
export const finitureDi = (m: Materiale): Finitura[] => FINITURE.filter(f => DATI[f].materiale === m)
export const nomeMateriale = (m: Materiale) => (m === 'ferro' ? 'ferro' : 'acciaio inox')

/** «40x20x2.S», «50x10x1,5.G» (stessa scritta del motore) */
export const etichettaTubo = (k: string, f: Finitura) => E.util.ktag(k, f)

/** Misure del catalogo del motore usabili per il materiale (ferro: solo spessori 1,5 / 2 / 3) */
export function misureDi(m: Materiale): string[] {
  return Object.entries(E.CAT).filter(([, c]) => m === 'inox' || SPESSORI_FERRO.includes(c.s)).map(([k]) => k)
}
