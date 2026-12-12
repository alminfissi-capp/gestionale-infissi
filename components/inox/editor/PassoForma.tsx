'use client'

// Passo 1 · Forma: schemi pronti, misure esterne, disegno frontale con montanti, traversi e
// divisione delle ante trascinabili, pannello del riquadro scelto. Come PASSO 1 dell'originale.
import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { toast } from 'sonner'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import CampoNumero from './CampoNumero'
import MiniaturaVetrina from '../MiniaturaVetrina'
import PannelloRiquadro from './PannelloRiquadro'
import SvgMotore, { puntoNelDisegno } from './SvgMotore'
import type { Vetrina } from './useVetrina'

const ANTEPRIME = Object.entries(E.PRESETS).map(([k, v]) => {
  const t = E.defaultProject()
  E.applyPreset(t, k)
  return { k, nome: v.name, progetto: t }
})

type Trascina = { el: DOMStringMap; partenza: ProgettoInox; mosso: boolean }

export default function PassoForma({ v, selC, onSeleziona }: { v: Vetrina; selC: number; onSeleziona: (id: number) => void }) {
  const { p, modifica, registraPasso } = v
  const trascina = useRef<Trascina | null>(null)
  const svg = useMemo(() => E.svg.front(p, { edit: 1, sel: selC }), [p, selC])

  const giu = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = (e.target as Element).closest<HTMLElement | SVGElement>('[data-mul],[data-tra],[data-split],[data-cell]')
    if (!t) return
    if (t.dataset.cell) { onSeleziona(Number(t.dataset.cell)); return }
    trascina.current = { el: { ...t.dataset }, partenza: p, mosso: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const muovi = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = trascina.current
    if (!d) return
    const pt = puntoNelDisegno(e.currentTarget, e.clientX, e.clientY)
    if (!pt) return
    d.mosso = true
    const el = d.el
    if (el.split) onSeleziona(Number(el.split))
    modifica(q => {
      if (el.mul) E.ops.moveMullion(q, Number(el.mul), Math.round(pt.x))
      else if (el.tra) { const [j, k] = el.tra.split(',').map(Number); E.ops.moveTransom(q, j, k, Math.round(pt.y)) }
      else if (el.split) E.ops.moveSplit(q, Number(el.split), Math.round(pt.x))
    }, { storia: false })
  }
  const su = () => {
    const d = trascina.current
    trascina.current = null
    if (d?.mosso) registraPasso(d.partenza)
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white p-4">
        <h2 className="mb-3 font-semibold">Parti da uno schema</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ANTEPRIME.map(a => (
            <button key={a.k} type="button" className="flex flex-col items-center gap-1 rounded-lg border-2 border-border bg-white p-2 text-center text-xs font-medium hover:border-foreground"
              onClick={() => {
                modifica(q => E.applyPreset(q, a.k))
                toast('Schema applicato. Se non ti piace premi «Annulla» in basso.')
              }}>
              <MiniaturaVetrina progetto={a.progetto} className="h-16 w-full" />
              {a.nome}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-3 rounded-xl border bg-white p-4">
          <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
            <CampoNumero etichetta="Larghezza L (mm)" valore={p.frame.L} onConferma={n => { if (n && n > 0) modifica(q => { q.frame.L = n }) }} />
            <CampoNumero etichetta="Altezza H (mm)" valore={p.frame.H} onConferma={n => { if (n && n > 0) modifica(q => { q.frame.H = n }) }} />
          </div>
          <p className="text-sm text-muted-foreground">Tocca un riquadro per sceglierne il tipo. Trascina i montanti, i traversi e il pallino rosso tra due ante per spostarli.</p>
          <SvgMotore svg={svg} className="h-[60vh] min-h-80" onPointerDown={giu} onPointerMove={muovi} onPointerUp={su} />
        </div>
        <PannelloRiquadro v={v} selC={selC} onSeleziona={onSeleziona} />
      </div>
    </div>
  )
}
