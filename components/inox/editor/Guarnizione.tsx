'use client'

// Guarnizione: costo indicativo al metro e metri totali (due lati del vetro).
import { InoxEngine as E } from '@/lib/inox/motore'
import CampoNumero from './CampoNumero'
import type { Vetrina } from './useVetrina'

const { f1, eur } = E.util

export default function Guarnizione({ v }: { v: Vetrina }) {
  const { p, calc, modifica } = v
  return (
    <div className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">Guarnizione</h2>
      <div className="max-w-40"><CampoNumero nonNegativo etichetta="€ al metro" passo="0.01" valore={p.prices.gasket} onConferma={n => modifica(q => { q.prices.gasket = n ?? 0 })} /></div>
      <p className="text-sm text-muted-foreground">{f1(calc.gask.m)} m in totale (due lati del vetro) · {eur(calc.gask.cost)}</p>
    </div>
  )
}
