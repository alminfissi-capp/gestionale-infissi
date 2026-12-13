'use client'

// Finitura generale dei tubi (Fase 1): vale per tutti; poi in Progettazione si cambia tubo per tubo.
// Non e' salvata: si ricava dai tubi. Con finiture miste chiede prima di cambiarle tutte.
import { applicaFinitura, finituraGenerale, tubiConFinitura, tuttiCon } from '@/lib/inox/finitura'
import type { Finitura } from '@/lib/inox/motore'
import type { Vetrina } from './useVetrina'

const NOMI: Record<Finitura, { pulsante: string; tubi: string }> = {
  sat: { pulsante: 'Satinati', tubi: 'satinati' },
  lucido: { pulsante: 'Lucidi', tubi: 'lucidi' },
  grezzo: { pulsante: 'Grezzi', tubi: 'grezzi' },
  nero: { pulsante: 'Neri', tubi: 'neri' },
  zincato: { pulsante: 'Zincati', tubi: 'zincati' },
}

export default function FinituraGenerale({ v }: { v: Vetrina }) {
  const attuale = finituraGenerale(v.p)
  const grezzi = tubiConFinitura(v.p, 'grezzo')

  const scegli = (f: Finitura) => {
    if (tuttiCon(v.p, f)) return
    if (attuale === 'miste') {
      const altra: Finitura = f === 'sat' ? 'grezzo' : 'sat'
      const n = tubiConFinitura(v.p, altra)
      if (!confirm(`${n} ${n === 1 ? 'tubo è' : 'tubi sono'} ${NOMI[altra].tubi.replace(/i$/, n === 1 ? 'o' : 'i')}: li rendo tutti ${NOMI[f].tubi}?`)) return
    }
    v.modifica(q => applicaFinitura(q, f))
  }

  return (
    <div className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">Finitura dei tubi</h2>
      <div className="grid grid-cols-2 gap-2">
        {(['sat', 'grezzo'] as const).map(f => (
          <button key={f} type="button" onClick={() => scegli(f)}
            className={`h-11 rounded-lg border text-base font-medium ${attuale === f ? 'border-foreground bg-foreground text-background' : 'bg-white hover:bg-slate-50'}`}>
            {NOMI[f].pulsante}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {attuale === 'miste'
          ? `Miste: ${grezzi} ${grezzi === 1 ? 'tubo grezzo' : 'tubi grezzi'}, gli altri satinati.`
          : 'Vale per tutti i tubi: in Progettazione puoi cambiare la finitura di un singolo tubo.'}
      </p>
    </div>
  )
}
