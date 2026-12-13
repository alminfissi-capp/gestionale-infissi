'use client'

// Fase 1 · Disegno: disegno frontale fermo a sinistra (montanti, traversi e divisione delle ante
// trascinabili, tocco sul riquadro), a destra la colonna che scorre: schemi, misure, riquadro scelto,
// vetri, finitura generale dei tubi, accessori. Sotto lg il disegno resta fermo in alto.
import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { toast } from 'sonner'
import { InoxEngine as E, type ProgettoInox } from '@/lib/inox/motore'
import type { ListinoInox } from '@/types/inox'
import Avvisi from './Avvisi'
import CampoNumero from './CampoNumero'
import ElencoAccessori from './ElencoAccessori'
import FinituraGenerale from './FinituraGenerale'
import MiniaturaVetrina from '../MiniaturaVetrina'
import PannelloRiquadro from './PannelloRiquadro'
import SceltaVetri from './SceltaVetri'
import SvgMotore, { puntoNelDisegno } from './SvgMotore'
import type { Vetrina } from './useVetrina'

const ANTEPRIME = Object.entries(E.PRESETS).map(([k, v]) => {
  const t = E.defaultProject()
  E.applyPreset(t, k)
  return { k, nome: v.name, progetto: t }
})

type Trascina = { el: DOMStringMap; partenza: ProgettoInox; mosso: boolean }

export default function FaseDisegno({ v, listino, elenco, selC, onSeleziona, avvisi }: {
  v: Vetrina
  listino: ListinoInox
  elenco: Set<string>
  selC: number
  onSeleziona: (id: number) => void
  avvisi: string[]
}) {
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
    <div className="group/fase gap-3 lg:grid lg:h-full lg:grid-cols-[3fr_2fr]">
      <div className="sticky top-0 z-10 h-[min(45dvh,22rem)] group-has-[input:focus]/fase:static max-lg:landscape:static border bg-white p-2 max-lg:rounded-none lg:static lg:rounded-xl lg:h-full lg:min-h-0">
        <SvgMotore svg={svg} className="h-full" onPointerDown={giu} onPointerMove={muovi} onPointerUp={su} />
      </div>

      <div className="mt-3 space-y-3 lg:mt-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
        <Avvisi avvisi={avvisi} />
        <p className="text-sm text-muted-foreground">Tocca un riquadro per sceglierne il tipo. Trascina i montanti, i traversi e il pallino rosso tra due ante per spostarli.</p>
        <div className="rounded-xl border bg-white p-4">
          <h2 className="mb-3 font-semibold">Parti da uno schema</h2>
          <div className="grid grid-cols-3 gap-2">
            {ANTEPRIME.map(a => (
              <button key={a.k} type="button" className="flex flex-col items-center gap-1 rounded-lg border-2 border-border bg-white p-2 text-center text-xs font-medium hover:border-foreground"
                onClick={() => {
                  modifica(q => E.applyPreset(q, a.k))
                  toast('Schema applicato. Se non ti piace premi «Annulla» in basso.')
                }}>
                <MiniaturaVetrina progetto={a.progetto} className="h-14 w-full" />
                {a.nome}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-xl border bg-white p-4">
          <CampoNumero etichetta="Larghezza L (mm)" valore={p.frame.L} onConferma={n => { if (n && n > 0) modifica(q => { q.frame.L = n }) }} />
          <CampoNumero etichetta="Altezza H (mm)" valore={p.frame.H} onConferma={n => { if (n && n > 0) modifica(q => { q.frame.H = n }) }} />
        </div>
        <PannelloRiquadro v={v} selC={selC} onSeleziona={onSeleziona} />
        <SceltaVetri v={v} listino={listino} />
        <FinituraGenerale v={v} elenco={elenco} />
        <ElencoAccessori v={v} listino={listino} />
      </div>
    </div>
  )
}
