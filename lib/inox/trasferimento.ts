// Quali righe di un preventivo tolgono un nuovo trasferimento "sostituisci": quelle dello stesso
// rilievo FP oppure dello stesso progetto inox, mai le altre. Puro.
export type SostituisciRighe = { rilievoId: string } | { progettoInoxId: string } | null

export function righeDaSostituire(
  esistenti: { id: string; config_fppro: unknown; config_inox: unknown }[],
  s: SostituisciRighe,
): string[] {
  if (!s) return []
  if ('rilievoId' in s) return esistenti.filter(r => (r.config_fppro as { rilievoId?: string } | null)?.rilievoId === s.rilievoId).map(r => r.id)
  return esistenti.filter(r => (r.config_inox as { progettoId?: string } | null)?.progettoId === s.progettoInoxId).map(r => r.id)
}
