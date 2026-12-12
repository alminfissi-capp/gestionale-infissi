'use client'

// Vetro della sezione scelta (Fase 2): tipo e spessore (si cambiano in Fase 1) e «Centra il vetro».
import { Button } from '@/components/ui/button'
import { InoxEngine as E, type NodoId } from '@/lib/inox/motore'
import type { Vetrina } from './useVetrina'

const VETRO_DEL_NODO: Partial<Record<NodoId, 'A' | 'F'>> = { TA: 'A', TF: 'F', MF: 'F' }

export default function VetroNodo({ v, node }: { v: Vetrina; node: NodoId }) {
  const kind = VETRO_DEL_NODO[node]
  if (!kind) return null
  const G = v.p.glass[kind]
  return (
    <div className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">Vetro {kind === 'A' ? 'delle ante' : 'dei fissi'}</h2>
      <p className="text-sm"><b>{G.type}</b> · {G.t} mm <span className="text-muted-foreground">(si cambia nel passo Disegno)</span></p>
      <Button variant="outline" className="h-11 w-full" onClick={() => v.modifica(q => E.centerGlass(q, node))}>Centra il vetro</Button>
    </div>
  )
}
