'use client'

// Serie attivate e cartelle di accessori: si legge la copia nel dispositivo (anche senza rete)
// e, se c'e' la rete, la si rinfresca dal server.
import { useCallback, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { leggiSerieAccessori } from '@/actions/rilievo-serie'
import type { ElencoSerieAccessori } from '@/types/rilievo-serie'

/** Rilegge dal server e sostituisce la copia locale. Errore = la copia resta com'era. */
export async function aggiornaSerieAccessoriLocali(): Promise<{ errore: string } | null> {
  try {
    const r = await leggiSerieAccessori()
    if ('errore' in r) return r
    await db.serieAccessori.put({ chiave: 'tutto', dati: r, aggiornatoAt: new Date().toISOString() })
    return null
  } catch {
    return { errore: 'Serie e cartelle non raggiungibili: serve la rete' }
  }
}

/**
 * `caricato`: la lettura locale e' finita (prima e' undefined). `elenco` null = nessuna copia
 * nel dispositivo (mai aperto con la rete).
 */
export function useSerieAccessori(): { elenco: ElencoSerieAccessori | null; caricato: boolean; ricarica: () => Promise<{ errore: string } | null> } {
  const riga = useLiveQuery(() => db.serieAccessori.get('tutto').then(r => r ?? null), [])
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine) void aggiornaSerieAccessoriLocali()
  }, [])
  const ricarica = useCallback(() => aggiornaSerieAccessoriLocali(), [])
  return { elenco: riga?.dati ?? null, caricato: riga !== undefined, ricarica }
}
