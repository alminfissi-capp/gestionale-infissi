'use client'

// Contenitore dei disegni del motore inox. Il motore produce stringhe SVG (testi gia' passati da
// esc()) con attributi data-* sulle parti trascinabili: qui si inseriscono cosi' come sono e si
// passano agli handler gli eventi con le coordinate nel sistema del disegno (millimetri).
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
import { COLORI_DISEGNO } from '../colori'

export interface PuntoSvg { x: number; y: number }

/** Coordinate del puntatore nel disegno (mm), dall'svg dentro il contenitore */
export function puntoNelDisegno(contenitore: Element, clientX: number, clientY: number): PuntoSvg | null {
  const svg = contenitore instanceof SVGSVGElement ? contenitore : contenitore.querySelector('svg')
  const m = svg?.getScreenCTM()
  if (!svg || !m) return null
  const p = svg.createSVGPoint()
  p.x = clientX; p.y = clientY
  const q = p.matrixTransform(m.inverse())
  return { x: q.x, y: q.y }
}

export default function SvgMotore({ svg, className = '', onPointerDown, onPointerMove, onPointerUp, onWheel }: {
  svg: string
  className?: string
  onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove?: (e: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp?: (e: ReactPointerEvent<HTMLDivElement>) => void
  onWheel?: (e: ReactWheelEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      className={`touch-none select-none [&>svg]:block [&>svg]:size-full ${className}`}
      style={COLORI_DISEGNO}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
