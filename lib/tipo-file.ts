const estensione = (nome: string) => (nome.includes('.') ? nome.split('.').pop()!.toLowerCase() : '')

/** PDF dall'estensione; senza estensione decide il tipo dichiarato dal server. */
export function isPdf(nome: string, contentType?: string | null): boolean {
  const ext = estensione(nome)
  if (ext) return ext === 'pdf'
  return (contentType ?? '').toLowerCase().includes('application/pdf')
}

const APRIBILI = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'txt'])

/** Il browser li mostra da solo; tutto il resto (DXF, STEP, ZIP...) si scarica. */
export function siApreNelBrowser(nome: string): boolean {
  return APRIBILI.has(estensione(nome))
}
