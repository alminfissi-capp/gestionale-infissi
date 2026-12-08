'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getSerieAccessoriFp, type SerieAccessoriFp } from '@/actions/rilievo-fp'
import { aggiungiAccessorio } from '@/lib/rilievo-unico'
import type { AccessorioAggiunto } from '@/types/rilievo-fp'
import DialogAccessorioFp from './DialogAccessorioFp'
import DialogAccessoriCartelle from '@/components/rilievo-grafico/DialogAccessoriCartelle'
import type { GruppoAccessori } from '@/types/rilievo-serie'

/** Accessori delle cartelle delle serie accese (solo voce disegnata) */
export interface CartelleVoce {
  gruppi: (testo: string) => GruppoAccessori[]
  /** Nessuna copia delle cartelle nel dispositivo (mai aperto con la rete) */
  senzaCopia: boolean
}

const numero = (s: string): number | null => {
  const n = Number(s.replace(',', '.'))
  return s.trim() === '' || !Number.isFinite(n) ? null : n
}

/**
 * Accessori presi a mano dal catalogo di FP PRO (es. MEDISYSTEM: maniglione FIMET, motore
 * vasistas), con la quantita'. Sfogliare il catalogo richiede la rete; l'elenco no.
 */
export default function AccessoriAggiunti({ lista, isOnline, onCambia, cartelle }: {
  lista: AccessorioAggiunto[]
  isOnline: boolean
  onCambia: (lista: AccessorioAggiunto[]) => void
  /** Assente = solo catalogo intero (voce FP) */
  cartelle?: CartelleVoce
}) {
  const [serie, setSerie] = useState<SerieAccessoriFp[] | null>(null)
  const [aperto, setAperto] = useState(false)
  const [apertoCartelle, setApertoCartelle] = useState(false)
  // Con serie accese e cartelle non vuote si parte dalle cartelle (anche senza rete).
  const conCartelle = !!cartelle && cartelle.gruppi('').length > 0
  const apri = async () => {
    if (!serie) {
      const r = await getSerieAccessoriFp()
      if ('errore' in r) { toast.error(r.errore); return }
      setSerie(r)
    }
    setAperto(true)
  }
  return (
    <div className="space-y-1">
      <p className="text-sm">Accessori aggiunti</p>
      {lista.map((a, i) => (
        <div key={`${a.serie}|${a.codice}`} className="flex items-center gap-1 text-xs">
          <span className="min-w-0 flex-1"><span className="block truncate">{a.descrizione || a.codice}</span><span className="block text-muted-foreground">{a.codice}</span></span>
          <Input aria-label={`Quantità ${a.codice}`} className="h-7 w-14" inputMode="numeric" value={a.quantita || ''}
            onChange={e => {
              const n = numero(e.target.value)
              onCambia(lista.map((x, j) => (j === i ? { ...x, quantita: n !== null && n >= 0 ? n : 0 } : x)))
            }} />
          <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Togli ${a.codice}`}
            onClick={() => onCambia(lista.filter((_, j) => j !== i))}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className={`w-full gap-1.5 ${cartelle ? 'min-h-11' : ''}`} disabled={!conCartelle && !isOnline}
        onClick={() => (conCartelle ? setApertoCartelle(true) : void apri())}>
        <Plus className="size-4" />Aggiungi accessorio
      </Button>
      {!conCartelle && !isOnline && <p className="text-xs text-muted-foreground">
        {cartelle?.senzaCopia ? 'Apri una volta con la rete per avere le cartelle nel tablet.' : 'Serve la rete per sfogliare il catalogo.'}
      </p>}
      {apertoCartelle && cartelle && (
        <DialogAccessoriCartelle aperto gruppi={cartelle.gruppi} catalogoDisponibile={isOnline}
          onChiudi={() => setApertoCartelle(false)}
          onCatalogo={() => { setApertoCartelle(false); void apri() }}
          onAggiungi={v => {
            onCambia(aggiungiAccessorio(lista, { codice: v.codice, descrizione: v.descrizione, serie: v.serieAccessorio }))
            toast.success(`Aggiunto ${v.codice}`)
          }} />
      )}
      {aperto && serie && (
        <DialogAccessorioFp aperto serie={serie} onChiudi={() => setAperto(false)}
          onAggiungi={a => {
            onCambia(aggiungiAccessorio(lista, a))
            toast.success(`Aggiunto ${a.codice}`)
          }} />
      )}
    </div>
  )
}
