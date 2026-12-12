// Piccole regole condivise dall'editor e dalle action inox. Puro.

/** Testo di un campo numerico -> valore da confermare, oppure 'scarta' (si torna al valore di prima) */
export function leggiNumero(testo: string, opz: { vuotoNull?: boolean; nonNegativo?: boolean }): { valore: number | null } | 'scarta' {
  const t = testo.trim().replace(',', '.')
  if (t === '') return opz.vuotoNull ? { valore: null } : 'scarta'
  const n = Number(t)
  if (!Number.isFinite(n)) return 'scarta'
  return { valore: opz.nonNegativo ? Math.max(0, n) : n }
}

/** Posto della vetrina nuova: dopo la piu' alta, cosi' l'ordine non si ripete mai */
export function prossimoOrdine(ordini: number[]): number {
  return ordini.reduce((m, o) => Math.max(m, o), 0) + 1
}

/** Percorsi nello storage dei disegni inox (preventivi-allegati/{org}/inox/…) da indirizzi pubblici */
export function percorsiImmaginiInox(url: (string | null)[], orgId: string): string[] {
  const segno = '/storage/v1/object/public/preventivi-allegati/'
  return url.flatMap(u => {
    const i = u?.indexOf(segno) ?? -1
    if (!u || i < 0) return []
    const percorso = decodeURIComponent(u.slice(i + segno.length))
    return percorso.startsWith(`${orgId}/inox/`) ? [percorso] : []
  })
}
