// Quanto dobbiamo ai fornitori, a colpo d'occhio: scadenze con data non pagate (e quante gia' scadute)
// e scadenze da programmare (senza data). Pagate e annullate fuori. Puro.
import type { CategoriaScadenza } from '@/types/commessa'
export interface RigaRiepilogo { data_scadenza: string | null; importo: number | string; pagato: boolean; annullata: boolean }
export interface Somma { importo: number; n: number }
export interface RiepilogoScadenze { programmate: Somma; scadute: Somma; daProgrammare: Somma; totale: number }

const cent = (x: number) => Math.round(x * 100) / 100

/** oggi = 'AAAA-MM-GG' (ora di Roma); scaduta = data prima di oggi */
export function riepilogoScadenze(righe: RigaRiepilogo[], oggi: string): RiepilogoScadenze {
  const s = { programmate: { importo: 0, n: 0 }, scadute: { importo: 0, n: 0 }, daProgrammare: { importo: 0, n: 0 } }
  for (const r of righe) {
    if (r.pagato || r.annullata) continue
    const importo = Number(r.importo) || 0
    const dove = r.data_scadenza === null ? s.daProgrammare : s.programmate
    dove.importo += importo; dove.n++
    if (r.data_scadenza !== null && r.data_scadenza < oggi) { s.scadute.importo += importo; s.scadute.n++ }
  }
  for (const x of Object.values(s)) x.importo = cent(x.importo)
  return { ...s, totale: cent(s.programmate.importo + s.daProgrammare.importo) }
}

/** Nomi a video delle categorie. «assegno» resta il valore salvato ma si chiama Fornitori (assegni e bonifici ai fornitori) */
export const NOMI_CATEGORIA: Record<CategoriaScadenza, string> = {
  assegno: 'Fornitori', finanziamento: 'Finanziamenti', utenza: 'Utenze', tassa: 'Tasse / Contributi', altro: 'Altro',
}
const ORDINE: CategoriaScadenza[] = ['assegno', 'finanziamento', 'utenza', 'tassa', 'altro']

export interface RigaCategoria extends RiepilogoScadenze { categoria: CategoriaScadenza }

/** Tabella dei debiti per categoria (sempre tutte e cinque), con la riga del totale */
export function scadenzePerCategoria(righe: (RigaRiepilogo & { categoria: string | null })[], oggi: string): { righe: RigaCategoria[]; totale: RiepilogoScadenze } {
  const cat = (c: string | null): CategoriaScadenza => (ORDINE.includes(c as CategoriaScadenza) ? c as CategoriaScadenza : 'altro')
  return {
    righe: ORDINE.map(c => ({ categoria: c, ...riepilogoScadenze(righe.filter(r => cat(r.categoria) === c), oggi) })),
    totale: riepilogoScadenze(righe, oggi),
  }
}
