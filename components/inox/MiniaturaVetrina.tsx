'use client'

// Miniatura della vista frontale di una vetrina (disegno del motore inox).
import { useMemo } from 'react'
import { InoxEngine as E } from '@/lib/inox/motore'
import { COLORI_DISEGNO } from './colori'

export default function MiniaturaVetrina({ progetto, className = 'size-16' }: { progetto: unknown; className?: string }) {
  const svg = useMemo(() => E.svg.front(E.migrate(progetto), { mini: 1 }), [progetto])
  // La stringa viene dal motore, che passa ogni testo da esc(): niente HTML dell'utente non filtrato.
  return <div className={`shrink-0 [&>svg]:size-full ${className}`} style={COLORI_DISEGNO} dangerouslySetInnerHTML={{ __html: svg }} />
}
