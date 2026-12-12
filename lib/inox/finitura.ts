// Finitura generale dei tubi della vetrina (Fase 1): non e' un dato salvato, si ricava dai tubi dei
// nodi usati dal disegno. Cambiarla mette la stessa finitura a tutti i tubi. Puro.
import { InoxEngine as E, type Finitura, type NodoId, type ProgettoInox } from '@/lib/inox/motore'

export type FinituraGenerale = Finitura | 'miste'

const tubiUsati = (p: ProgettoInox) => {
  const usati = E.usedNodes(p)
  return (Object.keys(p.nodes) as NodoId[]).filter(k => usati[k]).flatMap(k => p.nodes[k].items)
}

export function finituraGenerale(p: ProgettoInox): FinituraGenerale {
  const fin = new Set(tubiUsati(p).map(i => i.fin))
  if (fin.size > 1) return 'miste'
  return fin.has('grezzo') ? 'grezzo' : 'sat'
}

export function tubiConFinitura(p: ProgettoInox, f: Finitura): number {
  return tubiUsati(p).filter(i => i.fin === f).length
}

/** Tutti i tubi di tutti i nodi (anche quelli non usati ora) prendono la finitura f */
export function applicaFinitura(q: ProgettoInox, f: Finitura): void {
  for (const n of Object.values(q.nodes)) for (const i of n.items) i.fin = f
}
