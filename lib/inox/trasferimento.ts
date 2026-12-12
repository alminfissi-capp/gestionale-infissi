// Quali righe di un preventivo tolgono un nuovo trasferimento "sostituisci": quelle dello stesso
// rilievo FP oppure dello stesso progetto inox, mai le altre. Puro.
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'

export type SostituisciRighe = { rilievoId: string } | { progettoInoxId: string } | null

export function righeDaSostituire(
  esistenti: { id: string; config_fppro: unknown; config_inox: unknown }[],
  s: SostituisciRighe,
): string[] {
  if (!s) return []
  if ('rilievoId' in s) return esistenti.filter(r => (r.config_fppro as { rilievoId?: string } | null)?.rilievoId === s.rilievoId).map(r => r.id)
  return esistenti.filter(r => (r.config_inox as { progettoId?: string } | null)?.progettoId === s.progettoInoxId).map(r => r.id)
}

/** Note della riga del preventivo per una vetrina: posizione, vetri, finitura del tubolare, accessori usati */
export function noteRigaInox(progetto: ProgettoInox, posizione: string): string {
  const c = E.calc(progetto)
  const finiture = new Set(c.prof.map(x => x.f))
  const tubolare = finiture.size === 2 ? 'satinato e grezzo' : finiture.has('grezzo') ? 'grezzo' : 'satinato'
  const accessori = c.acc.filter(a => a.qt > 0).map(a => a.d.trim()).filter(Boolean)
  return [
    posizione.trim() ? `Posizione: ${posizione.trim()}` : null,
    c.cnt.a > 0 ? `Vetro ante: ${progetto.glass.A.type}` : null,
    c.cnt.f > 0 ? `Vetro fissi: ${progetto.glass.F.type}` : null,
    `Tubolare: ${tubolare}`,
    accessori.length ? `Accessori: ${accessori.join(', ')}` : null,
  ].filter(Boolean).join('\n')
}
