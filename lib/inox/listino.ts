// Listino inox: valori di partenza e copia nei progetti. Puro, senza Supabase.
import type { Materiale } from '@/lib/inox/finiture'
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
  // Gli accessori sono scelti vetrina per vetrina: si aggiornano solo i prezzi (stesso codice, o stessa descrizione)
  q.acc = q.acc.map(a => {
    const da = l.acc.find(x => (a.c && x.c === a.c) || (!a.c && !x.c && x.d === a.d)) ?? l.acc.find(x => x.d === a.d)
    return da && da.p > 0 ? { ...a, p: da.p } : a
  })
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
  const nomi = [...new Set([...Object.keys(l.vetri), ...Object.keys(l.spessori ?? {})])].filter(n => n !== 'Altro')
  for (const a of attuali) if (a && a !== 'Altro' && !nomi.includes(a)) nomi.push(a)
  return [...nomi, 'Altro']
}

/** Per la scelta del vetro: i vetri dell'archivio di oggi che il progetto non ha si aggiungono (prezzo e spessore
 *  dall'archivio); quelli gia' nel progetto tengono i loro valori. I prezzi del progetto cambiano solo con «Aggiorna prezzi». */
export function conVetriArchivio(progetto: ListinoInox, archivio: ListinoInox | null): ListinoInox {
  if (!archivio) return progetto
  const vetri = { ...progetto.vetri }
  const spessori = { ...(progetto.spessori ?? {}) }
  for (const [nome, prezzo] of Object.entries(archivio.vetri)) if (!(nome in vetri)) vetri[nome] = prezzo
  for (const [nome, t] of Object.entries(archivio.spessori ?? {})) if (!(nome in spessori)) spessori[nome] = t
  return { ...progetto, vetri, spessori }
}

/** Spessore del tipo: archivio, poi catalogo del motore; null se non si sa (si scrive a mano) */
export function spessoreVetro(l: ListinoInox, nome: string): number | null {
  const t = l.spessori?.[nome] ?? E.GLASS.find(g => g[0] === nome)?.[1]
  return typeof t === 'number' && t > 0 ? t : null
}

export function nuovaVetrina(l: ListinoInox, nome: string, cliente: string, materiale: Materiale = 'inox'): ProgettoInox {
  // Il progetto d'esempio del motore ha sei €/m suoi: in una vetrina nuova valgono solo quelli del listino
  const base = E.migrate(E.defaultProject())
  base.prices.over = {}
  base.acc = E.util.clone(l.acc)
  const p = applicaListino(base, l)
  p.name = nome
  p.cliente = cliente
  p.ditta = 'A.L.M. Infissi'
  // Ferro: i tubi della vetrina d'esempio (tutti di misure che il ferro ha) diventano neri
  if (materiale === 'ferro') for (const n of Object.values(p.nodes)) for (const i of n.items) i.fin = 'nero'
  return p
}
