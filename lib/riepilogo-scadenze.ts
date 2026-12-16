// Quanto dobbiamo ai fornitori, a colpo d'occhio: scadenze con data non pagate (e quante gia' scadute)
// e scadenze da programmare (senza data). Pagate e annullate fuori. Puro.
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
