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

/** Copia prezzi, taglio, accessori e €/m² dei vetri nel progetto; forma e sezioni restano */
export function applicaListino(p: ProgettoInox, l: ListinoInox): ProgettoInox {
  const q = E.util.clone(p)
  q.prices = E.util.clone(l.prices)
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
