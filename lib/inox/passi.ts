// Passi dell'editor della vetrina inox e lettura di ?passo= (anche dei link fatti con i 4 passi di prima). Puro.
export const PASSI_EDITOR = ['disegno', 'progettazione', 'costi'] as const
export type PassoEditor = (typeof PASSI_EDITOR)[number]

const VECCHI: Record<string, PassoEditor> = { forma: 'disegno', tubi: 'progettazione', vetri: 'progettazione' }

export function passoDaParametro(v: string | null): PassoEditor {
  if (v && (PASSI_EDITOR as readonly string[]).includes(v)) return v as PassoEditor
  return (v && VECCHI[v]) || 'disegno'
}
