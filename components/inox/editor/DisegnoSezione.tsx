'use client'

// Disegno di una sezione (nodo) nel passo Tubi: griglia, asse, tubi e vetro trascinabili con la
// calamita sui bordi degli altri tubi, gruppo anta del montante, zoom e spostamento della vista.
// Comportamento copiato da PASSO 2 del programma originale.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { toast } from 'sonner'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InoxEngine as E, type NodoId, type ProgettoInox } from '@/lib/inox/motore'
import { COLORI_DISEGNO } from '../colori'
import { puntoNelDisegno } from './SvgMotore'
import type { Vetrina } from './useVetrina'

export interface Vista { x: number; y: number; w: number; h: number }

const GRIGLIA = `<defs><pattern id="g1" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="var(--line)" stroke-width=".15"/></pattern><pattern id="g2" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="url(#g1)"/><path d="M10 0H0V10" fill="none" stroke="var(--line)" stroke-width=".35"/></pattern></defs>`
const sn = (x: number) => Math.round(x * 2) / 2

export function vistaAdattata(p: ProgettoInox, node: NodoId, larghezza: number, altezza: number): Vista {
  const b = E.util.bounds(E.nodeRects(p, node))
  const m = Math.max(b.x2 - b.x1, b.y2 - b.y1) * 0.06 + 6
  const w = b.x2 - b.x1 + 2 * m, h = b.y2 - b.y1 + 2 * m
  const ar = larghezza / Math.max(1, altezza) || 1.6
  let vw = w, vh = h
  if (vw / vh < ar) vw = vh * ar; else vh = vw / ar
  return { x: (b.x1 + b.x2) / 2 - vw / 2, y: (b.y1 + b.y2) / 2 - vh / 2, w: vw, h: vh }
}

type Trascina =
  | { k: 'it'; id: number; p0: { x: number; y: number }; x0: number; y0: number; partenza: ProgettoInox; mosso: boolean }
  | { k: 'gl'; p0: { x: number; y: number }; x0: number; y0: number; partenza: ProgettoInox; mosso: boolean }
  | { k: 'grp'; sgn: number; p0: { x: number; y: number }; a0: number; partenza: ProgettoInox; mosso: boolean }
  | { k: 'pan'; c0: { x: number; y: number }; v0: Vista }

export default function DisegnoSezione({ v, node, sel, onSel, vista, onVista, className = 'h-[55vh] min-h-72' }: {
  v: Vetrina
  node: NodoId
  sel: number | null
  onSel: (id: number | null) => void
  vista: Vista | undefined
  onVista: (vista: Vista) => void
  /** Altezza del riquadro (h-full dentro una fase a disegno fermo) */
  className?: string
}) {
  const { p, modifica, registraPasso } = v
  const [contenitore, setContenitore] = useState<HTMLDivElement | null>(null)
  const [misura, setMisura] = useState<{ w: number; h: number } | null>(null)
  const trascina = useRef<Trascina | null>(null)

  useEffect(() => {
    if (!contenitore) return
    const ro = new ResizeObserver(([e]) => setMisura({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(contenitore)
    // La rotella fa zoom sul disegno: la pagina non deve scorrere (React registra onWheel passivo)
    const ferma = (e: WheelEvent) => e.preventDefault()
    contenitore.addEventListener('wheel', ferma, { passive: false })
    return () => { ro.disconnect(); contenitore.removeEventListener('wheel', ferma) }
  }, [contenitore])

  // Prima apertura della sezione: vista adattata al disegno
  useEffect(() => {
    if (!vista && misura && misura.w > 0) onVista(vistaAdattata(p, node, misura.w, misura.h))
  }, [vista, misura, p, node, onVista])

  const vv = vista ?? { x: 0, y: 0, w: 100, h: 60 }
  const interno = useMemo(() => {
    const asse = ['MA', 'MF', 'AA'].includes(node)
      ? `<line x1="0" y1="${vv.y}" x2="0" y2="${vv.y + vv.h}" stroke="#e8251a" stroke-width="1" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" pointer-events="none"/>` : ''
    return GRIGLIA + `<rect x="${vv.x}" y="${vv.y}" width="${vv.w}" height="${vv.h}" fill="url(#g2)"/>` + asse + E.svg.node(p, node, { edit: 1, sel })
  }, [p, node, sel, vv.x, vv.y, vv.w, vv.h])

  const zoom = (f: number, c?: { x: number; y: number }) => {
    const centro = c ?? { x: vv.x + vv.w / 2, y: vv.y + vv.h / 2 }
    onVista({ x: centro.x - (centro.x - vv.x) * f, y: centro.y - (centro.y - vv.y) * f, w: vv.w * f, h: vv.h * f })
  }

  const giu = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = (e.target as Element).closest<SVGElement>('[data-id],[data-g],[data-grp],[data-gen]')
    const pt = puntoNelDisegno(e.currentTarget, e.clientX, e.clientY)
    if (!pt) return
    if (t?.dataset.id) {
      const id = Number(t.dataset.id)
      const it = p.nodes[node].items.find(i => i.id === id)
      onSel(id)
      if (it) trascina.current = { k: 'it', id, p0: pt, x0: it.x, y0: it.y, partenza: p, mosso: false }
    } else if (t?.dataset.g) {
      onSel(null)
      const g = E.glassObj(p, node)
      trascina.current = { k: 'gl', p0: pt, x0: g.x, y0: g.y, partenza: p, mosso: false }
    } else if (t?.dataset.grp) {
      onSel(null)
      trascina.current = { k: 'grp', sgn: Number(t.dataset.sgn), p0: pt, a0: Number(p.nodes.MA.A) || 0, partenza: p, mosso: false }
    } else {
      if (t?.dataset.gen) toast('Questo tubo è copiato da un\'altra sezione: si cambia là.')
      onSel(null)
      trascina.current = { k: 'pan', c0: { x: e.clientX, y: e.clientY }, v0: vv }
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const muovi = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = trascina.current
    if (!d) return
    const larghezzaPx = e.currentTarget.getBoundingClientRect().width || 1
    if (d.k === 'pan') {
      const k = d.v0.w / larghezzaPx
      onVista({ ...d.v0, x: d.v0.x - (e.clientX - d.c0.x) * k, y: d.v0.y - (e.clientY - d.c0.y) * k })
      return
    }
    const pt = puntoNelDisegno(e.currentTarget, e.clientX, e.clientY)
    if (!pt) return
    d.mosso = true
    if (d.k === 'grp') {
      const a = E.util.r2(Math.max(0, sn(d.a0 + (pt.x - d.p0.x) * d.sgn)))
      modifica(q => { q.nodes.MA.A = a }, { storia: false })
      return
    }
    let nx = sn(d.x0 + (pt.x - d.p0.x)), ny = sn(d.y0 + (pt.y - d.p0.y))
    if (d.k === 'it') { // calamita sui bordi degli altri tubi
      const it = d.partenza.nodes[node].items.find(i => i.id === d.id)
      if (it) {
        const dm = E.util.dims(it), tol = 10 * vv.w / larghezzaPx
        const altri = E.nodeRects(d.partenza, node).filter(r => !(r.it && r.it.id === d.id && !r.gen))
        let bx: number | null = null, bdx = tol, by: number | null = null, bdy = tol
        for (const r of altri) {
          for (const ex of [r.x1, r.x2]) for (const off of [0, dm.w]) { const dd = Math.abs(nx + off - ex); if (dd < bdx) { bdx = dd; bx = ex - off } }
          for (const ey of [r.y1, r.y2]) for (const off of [0, dm.h]) { const dd = Math.abs(ny + off - ey); if (dd < bdy) { bdy = dd; by = ey - off } }
        }
        if (bx !== null) nx = bx
        if (by !== null) ny = by
      }
    }
    const x = E.util.r2(nx), y = E.util.r2(ny)
    modifica(q => {
      const o = d.k === 'it' ? q.nodes[node].items.find(i => i.id === d.id) : E.glassObj(q, node)
      if (o) { o.x = x; o.y = y }
    }, { storia: false })
  }

  const su = () => {
    const d = trascina.current
    trascina.current = null
    if (d && d.k !== 'pan' && d.mosso) registraPasso(d.partenza)
  }

  const rotella = (e: ReactWheelEvent<HTMLDivElement>) => {
    const pt = puntoNelDisegno(e.currentTarget, e.clientX, e.clientY)
    zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, pt ?? undefined)
  }

  return (
    <div className={`relative ${className}`}>
      <div ref={setContenitore} className="size-full touch-none select-none overflow-hidden rounded-lg border bg-white" style={COLORI_DISEGNO}
        onPointerDown={giu} onPointerMove={muovi} onPointerUp={su} onPointerCancel={su} onWheel={rotella}>
        <svg xmlns="http://www.w3.org/2000/svg" className="block size-full" viewBox={`${vv.x} ${vv.y} ${vv.w} ${vv.h}`} dangerouslySetInnerHTML={{ __html: interno }} />
      </div>
      <div className="absolute right-2 top-2 flex gap-1">
        <Button variant="outline" size="icon" className="size-10 bg-white" aria-label="Ingrandisci" onClick={() => zoom(1 / 1.3)}><ZoomIn className="size-4" /></Button>
        <Button variant="outline" size="icon" className="size-10 bg-white" aria-label="Rimpicciolisci" onClick={() => zoom(1.3)}><ZoomOut className="size-4" /></Button>
        <Button variant="outline" size="icon" className="size-10 bg-white" aria-label="Adatta" onClick={() => misura && onVista(vistaAdattata(p, node, misura.w, misura.h))}><Maximize2 className="size-4" /></Button>
      </div>
    </div>
  )
}
