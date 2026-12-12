// Listino inox: valori di partenza e copia nei progetti. Puro, senza Supabase.
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import type { ListinoInox } from '@/types/inox'

const PREZZO_VETRO_INIZIALE = 48

/** Listino di partenza = i prezzi del progetto di esempio del programma originale */
export function listinoIniziale(): ListinoInox {
  const d = E.defaultProject()
  return {
    prices: E.util.clone(d.prices),
    vetri: Object.fromEntries(E.GLASS.map(([nome]) => [nome, PREZZO_VETRO_INIZIALE])),
    acc: E.util.clone(d.acc),
    cut: E.util.clone(d.cut),
  }
}

/** Copia prezzi, taglio, accessori e €/m² dei vetri nel progetto; forma, sezioni e i €/m forzati
 *  nella vetrina (offerte del fornitore) restano. Accetta anche JSON vecchi o incompleti. */
export function applicaListino(p: ProgettoInox, l: ListinoInox): ProgettoInox {
  const q = E.migrate(p)
  q.prices = { ...E.util.clone(l.prices), over: { ...l.prices.over, ...q.prices.over } }
  q.cut = E.util.clone(l.cut)
  q.acc = E.util.clone(l.acc)
  for (const k of ['A', 'F'] as const) {
    const prezzo = l.vetri[q.glass[k].type]
    if (typeof prezzo === 'number' && Number.isFinite(prezzo)) q.glass[k].p = prezzo
  }
  return q
}

export function nuovaVetrina(l: ListinoInox, nome: string, cliente: string): ProgettoInox {
  const p = applicaListino(E.migrate(E.defaultProject()), l)
  p.name = nome
  p.cliente = cliente
  p.ditta = 'A.L.M. Infissi'
  return p
}
