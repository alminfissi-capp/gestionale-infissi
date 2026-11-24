'use client'

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { numeroPagine, PER_PAGINA } from '@/lib/paginazione'

interface Props {
  pagina: number
  totale: number
  onPagina: (p: number) => void
  perPagina?: number
  /** Nome delle voci al plurale, per la scritta del conteggio (es. "strutture") */
  voci?: string
  className?: string
}

/** Barra in fondo agli elenchi lunghi: prima / indietro / "Pagina x di y" / avanti / ultima. */
export default function Paginazione({ pagina, totale, onPagina, perPagina = PER_PAGINA, voci = 'voci', className }: Props) {
  const pagine = numeroPagine(totale, perPagina)
  const da = totale === 0 ? 0 : (pagina - 1) * perPagina + 1
  const a = Math.min(totale, pagina * perPagina)
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2', className)}>
      <span className="text-xs text-muted-foreground">
        {totale === 0 ? `Nessuna voce` : `${da.toLocaleString('it-IT')}–${a.toLocaleString('it-IT')} di ${totale.toLocaleString('it-IT')} ${voci}`}
      </span>
      {pagine > 1 && (
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon-sm" disabled={pagina <= 1} onClick={() => onPagina(1)} aria-label="Prima pagina">
            <ChevronsLeft className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)} aria-label="Pagina precedente">
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-24 text-center text-sm tabular-nums">Pagina {pagina} di {pagine}</span>
          <Button type="button" variant="outline" size="icon-sm" disabled={pagina >= pagine} onClick={() => onPagina(pagina + 1)} aria-label="Pagina successiva">
            <ChevronRight className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" disabled={pagina >= pagine} onClick={() => onPagina(pagine)} aria-label="Ultima pagina">
            <ChevronsRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
