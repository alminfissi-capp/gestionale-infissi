/**
 * Oscuranti (persiane e scuri) fuori dai certificati di trasmittanza: non hanno vetro e per ENEA la
 * Uw si chiede ai serramenti, non agli oscuranti (scelta dell'utente 2026-12-18).
 *
 * Riconosciuti dai dati della struttura, non dal nome: nessun vetro (riempimento 8510) e in piu'
 * le lamelle della persiana (nodo 8641) oppure nessun telaio fisso (nodo 8600: scuri, persiane
 * scorrevoli). Le due condizioni da sole non bastano: 8641 compare anche in una banconata vetrata,
 * e alcune porte non hanno il nodo telaio. Verificato sulle 4.670 strutture: 218 oscuranti, tutte
 * persiane e scuri tranne una zanzariera fissa e tre porte interne cieche EASY_DOOR (nessuna da ENEA).
 */
import type { NodoStruttura } from '../strutture-xml'

const VETRO = 8510
const LAMELLE_PERSIANA = 8641
const TELAIO = 8600

const tutti = (n: NodoStruttura[]): NodoStruttura[] => n.flatMap(x => [x, ...tutti(x.figli)])

export function eOscurante(albero: NodoStruttura[]): boolean {
  const nodi = tutti(albero)
  if (nodi.some(n => n.tipo === VETRO || n.pezzi.some(p => p.tipo === VETRO))) return false
  return nodi.some(n => n.tipo === LAMELLE_PERSIANA) || !nodi.some(n => n.tipo === TELAIO)
}
