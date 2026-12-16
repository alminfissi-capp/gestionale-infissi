// Finitura generale dei tubi della vetrina (Fase 1): non e' un dato salvato, si ricava dai tubi dei
// nodi usati dal disegno. Cambiarla mette la stessa finitura a tutti i tubi. Puro.
import { InoxEngine as E, type Finitura, type NodoId, type ProgettoInox } from '@/lib/inox/motore'
import { finitureDi, type Materiale } from '@/lib/inox/finiture'

export type FinituraGenerale = Finitura | 'miste'

// Il motore taglia i montanti del nodo MA per ogni montante e traverso intermedio, anche quando
// usedNodes non segna MA (nessuna anta accanto): quei tubi sono nel prezzo e vanno contati.
const conMontanti = (p: ProgettoInox) => { const L = E.layout(p); return L.mullions.length > 0 || L.transoms.length > 0 }

/** Nodi da mostrare in Progettazione: quelli del disegno, piu' MA se ci sono montanti o traversi */
export function nodiDaMostrare(p: ProgettoInox): NodoId[] {
  const usati = E.usedNodes(p)
  return (Object.keys(E.NODES) as NodoId[]).filter(k => usati[k] || (k === 'MA' && conMontanti(p)))
}

/** I tubi che finiscono davvero nei tagli e nel prezzo */
export const tubiUsati = (p: ProgettoInox) => {
  const usati = E.usedNodes(p)
  return (Object.keys(p.nodes) as NodoId[]).flatMap(k => {
    if (usati[k]) return p.nodes[k].items
    if (k === 'MA' && conMontanti(p)) return p.nodes.MA.items.filter(i => i.role === 'montante')
    return []
  })
}

/** Vero se tutti i tubi di tutti i nodi hanno gia' la finitura f (premere non cambierebbe niente) */
export function tuttiCon(p: ProgettoInox, f: Finitura): boolean {
  return Object.values(p.nodes).every(n => n.items.every(i => i.fin === f))
}

/** Vetrina senza tubi: la prima finitura del suo materiale */
export function finituraGenerale(p: ProgettoInox, materiale: Materiale = 'inox'): FinituraGenerale {
  const fin = new Set(tubiUsati(p).map(i => i.fin))
  if (fin.size > 1) return 'miste'
  return [...fin][0] ?? finitureDi(materiale)[0]
}

export function tubiConFinitura(p: ProgettoInox, f: Finitura): number {
  return tubiUsati(p).filter(i => i.fin === f).length
}

/** Cambio di materiale: ogni tubo prende la finitura di arrivo (mai inox e ferro insieme); la misura resta */
export function cambiaMateriale(q: ProgettoInox, arrivo: Finitura): void {
  applicaFinitura(q, arrivo)
}

/** Tutti i tubi di tutti i nodi (anche quelli non usati ora) prendono la finitura f */
export function applicaFinitura(q: ProgettoInox, f: Finitura): void {
  for (const n of Object.values(q.nodes)) for (const i of n.items) i.fin = f
}
