'use client'

// "Aggiorna prezzi da ESP": tutti gli articoli con codice confermato, 3 alla volta (il servizio ESP e'
// lento, fino a 90 s ad articolo; chiamate fetch, non server action, cosi' partono davvero insieme), con
// avanzamento e Ferma. Un prezzo letto da meno di 12 ore arriva subito.
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, RefreshCw, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { aggiornaInParallelo } from '@/lib/inox/coda-prezzi'
import type { ArticoloInox } from '@/types/inox'

export default function AggiornaPrezziEsp({ articoli, aggiornaPrezzo }: {
  articoli: ArticoloInox[]
  aggiornaPrezzo: (id: string) => Promise<boolean>
}) {
  const [stato, setStato] = useState<{ fatti: number; totale: number; errori: number } | null>(null)
  const fermo = useRef(false)
  const collegati = articoli.filter(a => a.codice_esp && a.stato_codice === 'confermato')

  const avvia = async () => {
    fermo.current = false
    const ids = collegati.map(a => a.id)
    let fatti = 0, errori = 0
    setStato({ fatti, totale: ids.length, errori })
    const esito = await aggiornaInParallelo(ids, 3, async id => {
      const ok = await aggiornaPrezzo(id)
      fatti++; if (!ok) errori++
      setStato({ fatti, totale: ids.length, errori })
      return ok
    }, () => fermo.current)
    setStato(null)
    if (esito.fermato) toast.info(`Fermato: ${esito.fatti} di ${ids.length} aggiornati`)
    else if (esito.errori) toast.error(`${esito.errori} prezzi non aggiornati: resta il prezzo di prima`)
    else toast.success(`${esito.fatti} prezzi aggiornati da ESP`)
  }

  if (stato) {
    return (
      <div className="flex items-center gap-2">
        <span className="flex h-11 items-center gap-2 rounded-md border px-3 text-sm">
          <Loader2 className="size-4 animate-spin" />{stato.fatti} di {stato.totale}{stato.errori ? ` · ${stato.errori} errori` : ''}
        </span>
        <Button variant="ghost" className="h-11" onClick={() => { fermo.current = true }}><Square className="mr-1 size-4" />Ferma</Button>
      </div>
    )
  }
  return (
    <Button className="h-11" disabled={collegati.length === 0} onClick={() => void avvia()}
      title={collegati.length === 0 ? 'Nessun articolo con codice ESP confermato' : undefined}>
      <RefreshCw className="mr-1 size-4" />Aggiorna prezzi da ESP ({collegati.length})
    </Button>
  )
}
