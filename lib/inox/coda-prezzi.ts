// Aggiornamento prezzi ESP dal browser: n articoli alla volta (il servizio ESP e' lento), fermabile,
// un errore su un articolo non ferma gli altri.

export async function aggiornaInParallelo(
  ids: string[],
  n: number,
  aggiorna: (id: string) => Promise<boolean>,
  fermato: () => boolean,
): Promise<{ fatti: number; errori: number; fermato: boolean }> {
  let prossimo = 0, fatti = 0, errori = 0
  const lavoratore = async () => {
    while (prossimo < ids.length && !fermato()) {
      const id = ids[prossimo++]
      let ok = false
      try { ok = await aggiorna(id) } catch { ok = false }
      fatti++
      if (!ok) errori++
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, ids.length)) }, lavoratore))
  return { fatti, errori, fermato: fatti < ids.length }
}
