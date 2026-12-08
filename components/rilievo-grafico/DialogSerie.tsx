'use client'

// Scelta delle serie della voce disegnata: caselle grandi da toccare, solo le serie attivate in
// Impostazioni rilievo (piu' quelle gia' nella voce, spegnibili). Funziona senza rete.
import { useMemo } from 'react'
import Link from 'next/link'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { db } from '@/lib/db'
import { serieDaMostrare } from '@/lib/rilievo-serie'
import type { ElencoSerieAccessori, NomiSerie } from '@/types/rilievo-serie'

/** Nomi delle serie dal catalogo nel dispositivo (anche senza rete) */
export function useNomiSerie(): NomiSerie {
  const serie = useLiveQuery(() => db.fpSerie.toArray(), [], [])
  return useMemo(() => new Map(serie.map(s => [s.fp_id, { nome: s.nome, descrizione: s.descrizione ?? null }])), [serie])
}

export default function DialogSerie({ aperto, onChiudi, elenco, serie, onCambia }: {
  aperto: boolean
  onChiudi: () => void
  /** null = nessuna copia nel dispositivo */
  elenco: ElencoSerieAccessori | null
  serie: number[]
  onCambia: (serie: number[]) => void
}) {
  const nomi = useNomiSerie()
  const caselle = serieDaMostrare(elenco ?? { serie: [], cartelle: [] }, serie, nomi)
  const accese = new Set(serie)
  const nessunaAttiva = !caselle.some(s => s.attiva)

  return (
    <Dialog open={aperto} onOpenChange={o => { if (!o) onChiudi() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Serie del serramento</DialogTitle>
          <DialogDescription>Tocca una o più serie: si vedranno solo le loro barre e gli accessori delle loro cartelle.</DialogDescription>
        </DialogHeader>
        {elenco === null && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">Elenco delle serie non ancora nel dispositivo: apri questa pagina una volta con la rete.</p>}
        {elenco !== null && nessunaAttiva && (
          <p className="text-sm text-muted-foreground">
            Nessuna serie attivata. <Link className="font-medium text-primary underline" href="/rilievo/impostazioni">Attivale in Impostazioni rilievo → Serie e accessori</Link>.
          </p>
        )}
        <div className="grid max-h-[60dvh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {caselle.map(s => {
            const on = accese.has(s.fpId)
            return (
              <button key={s.fpId} type="button" aria-pressed={on}
                className={`relative min-h-16 rounded-lg border-2 px-3 py-2 text-left transition-colors ${on ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'}`}
                onClick={() => onCambia(on ? serie.filter(x => x !== s.fpId) : [...serie, s.fpId])}>
                {on && <Check className="absolute right-2 top-2 size-4 text-primary" />}
                <b className="block truncate pr-5">{s.nome}</b>
                <span className="block truncate text-xs text-muted-foreground">{s.descrizione ?? ''}</span>
                {!s.attiva && <span className="block text-xs text-amber-700">non più attiva</span>}
              </button>
            )
          })}
        </div>
        <DialogFooter>
          <Button className="min-h-11" onClick={onChiudi}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
