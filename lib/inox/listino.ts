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
    const t = l.spessori?.[q.glass[k].type]
    if (typeof t === 'number' && Number.isFinite(t) && t > 0) q.glass[k].t = t
  }
  return q
}

/** Tipi di vetro da scegliere: quelli del listino (archivio), i tipi gia' usati che mancano, e «Altro» */
export function tipiVetro(l: ListinoInox, attuali: string[]): string[] {
  const nomi = Object.keys(l.vetri).filter(n => n !== 'Altro')
  for (const a of attuali) if (a && a !== 'Altro' && !nomi.includes(a)) nomi.push(a)
  return [...nomi, 'Altro']
}

/** Spessore del tipo: archivio, poi catalogo del motore; null se non si sa (si scrive a mano) */
export function spessoreVetro(l: ListinoInox, nome: string): number | null {
  const t = l.spessori?.[nome] ?? E.GLASS.find(g => g[0] === nome)?.[1]
  return typeof t === 'number' && t > 0 ? t : null
}

export function nuovaVetrina(l: ListinoInox, nome: string, cliente: string): ProgettoInox {
  // Il progetto d'esempio del motore ha sei €/m suoi: in una vetrina nuova valgono solo quelli del listino
  const base = E.migrate(E.defaultProject())
  base.prices.over = {}
  const p = applicaListino(base, l)
  p.name = nome
  p.cliente = cliente
  p.ditta = 'A.L.M. Infissi'
  return p
}
