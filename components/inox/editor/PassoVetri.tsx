'use client'

// Composizione provvisoria (sparisce nella Fase 1): vetri, guarnizione e accessori.
import type { ListinoInox } from '@/types/inox'
import ElencoAccessori from './ElencoAccessori'
import Guarnizione from './Guarnizione'
import SceltaVetri from './SceltaVetri'
import type { Vetrina } from './useVetrina'

export default function PassoVetri({ v, listino }: { v: Vetrina; listino: ListinoInox }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4"><SceltaVetri v={v} listino={listino} /><Guarnizione v={v} /></div>
      <ElencoAccessori v={v} listino={listino} />
    </div>
  )
}
