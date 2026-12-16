// Tubi di una vetrina da sistemare prima di passarla al preventivo: non in archivio (non si trovano) o senza prezzo
// (nessun €/m e €/kg della finitura a 0). Stessa funzione per gli avvisi dell'editor e per il blocco sul server. Puro.
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import { etichettaTubo } from '@/lib/inox/finiture'
import { tubiUsati } from '@/lib/inox/finitura'

export interface TuboDaSistemare { etichetta: string; motivo: 'non in archivio' | 'senza prezzo' }

export function tubiDaSistemare(p: ProgettoInox, disponibili: Set<string>): TuboDaSistemare[] {
  const visti = new Set<string>()
  const out: TuboDaSistemare[] = []
  for (const i of tubiUsati(p)) {
    const chiave = `${i.k}|${i.fin}`
    if (visti.has(chiave)) continue
    visti.add(chiave)
    const prezzo = E.util.pm(p, i.k, i.fin)
    if (!disponibili.has(chiave)) out.push({ etichetta: etichettaTubo(i.k, i.fin), motivo: 'non in archivio' })
    else if (!(Number.isFinite(prezzo) && prezzo > 0)) out.push({ etichetta: etichettaTubo(i.k, i.fin), motivo: 'senza prezzo' })
  }
  return out
}

/** Vetrine del progetto bloccate per il preventivo: id → «40x20x2.L (senza prezzo), …» */
export function vetrineBloccate(vetrine: { id: string; progetto: unknown }[], disponibili: Set<string>): Map<string, string> {
  const m = new Map<string, string>()
  for (const v of vetrine) {
    const t = tubiDaSistemare(E.migrate(v.progetto), disponibili)
    if (t.length) m.set(v.id, elencoDaSistemare(t))
  }
  return m
}

/** Messaggio per chi trasferisce: «40x20x2.L (senza prezzo), 30x30x1,2.N (non in archivio)» */
export const elencoDaSistemare = (t: TuboDaSistemare[]) => t.map(x => `${x.etichetta} (${x.motivo})`).join(', ')
